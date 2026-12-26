import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import type { AuthUser } from '../common/auth-user';
import { assertPatientInPractice } from '../common/tenancy/assert-in-practice';
import { practiceScopeFilter } from '../common/tenancy/practice-scope';
import type { CreatePaymentDto, ListPaymentsQuery } from './dto/payment.dto';
import {
  Payment,
  PaymentMethod,
  PaymentStatus,
  type PaymentDocument,
} from './schemas/payment.schema';

/** Rows returned at most; the totals always cover every match. */
const MAX_ROWS = 1000;
/** Tolerates a device clock slightly ahead of the server's. */
const CLOCK_SKEW_MS = 5 * 60_000;

type Populated = {
  _id: unknown;
  firstName?: string;
  lastName?: string;
  title?: string;
  start?: Date;
};

const nameOf = (p: unknown) => {
  const v = p as Populated | null;
  return v ? [v.firstName, v.lastName].filter(Boolean).join(' ') : null;
};

@Injectable()
export class PaymentsService {
  constructor(
    @InjectModel(Payment.name)
    private readonly paymentModel: Model<PaymentDocument>,
  ) {}

  async create(dto: CreatePaymentDto, user: AuthUser) {
    const { practiceId } = user;
    if (!practiceId) throw new BadRequestException('No practice on account');

    const paidAt = new Date(dto.paidAt);
    if (paidAt.getTime() > Date.now() + CLOCK_SKEW_MS) {
      throw new BadRequestException("The payment date can't be in the future");
    }
    await assertPatientInPractice(
      this.paymentModel.db,
      dto.patientId,
      practiceId,
    );
    if (dto.appointmentId) {
      const appointment = await this.paymentModel.db
        .model('Appointment')
        .exists({
          _id: new Types.ObjectId(dto.appointmentId),
          patientId: new Types.ObjectId(dto.patientId),
          ...practiceScopeFilter(practiceId),
        });
      if (!appointment) {
        throw new BadRequestException('Appointment not found for this patient');
      }
    }

    try {
      const created = await this.paymentModel.create({
        practiceId: new Types.ObjectId(practiceId),
        patientId: new Types.ObjectId(dto.patientId),
        appointmentId: dto.appointmentId
          ? new Types.ObjectId(dto.appointmentId)
          : undefined,
        amountPaise: Math.round(dto.amount * 100),
        method: dto.method,
        reference: dto.reference || undefined,
        note: dto.note || undefined,
        paidAt,
        recordedBy: new Types.ObjectId(user.userId),
        requestId: dto.requestId,
      });
      return this.findOne(String(created._id), practiceId);
    } catch (err) {
      if ((err as { code?: number }).code !== 11000) throw err;
      // The first attempt did save; answer the retry with that payment.
      const first = await this.paymentModel
        .findOne({
          requestId: dto.requestId,
          ...practiceScopeFilter(practiceId),
        })
        .select('_id')
        .lean();
      if (!first) throw err;
      return this.findOne(String(first._id), practiceId);
    }
  }

  async list(query: ListPaymentsQuery, practiceId: string | null) {
    const filter: Record<string, unknown> = practiceScopeFilter(practiceId);
    if (query.patientId) {
      filter.patientId = new Types.ObjectId(query.patientId);
    }
    if (query.appointmentId) {
      filter.appointmentId = new Types.ObjectId(query.appointmentId);
    }
    if (query.from || query.to) {
      filter.paidAt = {
        ...(query.from ? { $gte: new Date(query.from) } : {}),
        ...(query.to ? { $lt: new Date(query.to) } : {}),
      };
    }

    const [rows, sums] = await Promise.all([
      this.withRefs(this.paymentModel.find(filter))
        .sort({ paidAt: -1, _id: -1 })
        .limit(MAX_ROWS)
        .lean()
        .exec(),
      this.paymentModel.aggregate<{ _id: PaymentMethod; paise: number }>([
        { $match: { ...filter, status: PaymentStatus.RECEIVED } },
        { $group: { _id: '$method', paise: { $sum: '$amountPaise' } } },
      ]),
    ]);

    const paise = { upi: 0, card: 0, cash: 0 };
    for (const s of sums) paise[s._id] = s.paise;
    return {
      items: rows.map((r) => this.shape(r)),
      totals: {
        upi: paise.upi / 100,
        card: paise.card / 100,
        cash: paise.cash / 100,
        all: (paise.upi + paise.card + paise.cash) / 100,
      },
    };
  }

  async void(id: string, reason: string, user: AuthUser) {
    if (!Types.ObjectId.isValid(id)) {
      throw new NotFoundException('Payment not found');
    }
    const practiceId = user.practiceId ?? null;
    // The status condition makes a second void lose, keeping the first reason.
    const updated = await this.paymentModel.findOneAndUpdate(
      {
        _id: new Types.ObjectId(id),
        status: PaymentStatus.RECEIVED,
        ...practiceScopeFilter(practiceId),
      },
      {
        $set: {
          status: PaymentStatus.VOID,
          voidedAt: new Date(),
          voidedBy: new Types.ObjectId(user.userId),
          voidReason: reason,
        },
      },
    );
    const current = await this.findOne(id, practiceId);
    if (!updated) throw new ConflictException('This payment is already voided');
    return current;
  }

  private async findOne(id: string, practiceId: string | null) {
    const row = await this.withRefs(
      this.paymentModel.find({
        _id: new Types.ObjectId(id),
        ...practiceScopeFilter(practiceId),
      }),
    )
      .lean()
      .exec();
    if (!row[0]) throw new NotFoundException('Payment not found');
    return this.shape(row[0]);
  }

  private withRefs(q: ReturnType<Model<PaymentDocument>['find']>) {
    return q
      .populate('patientId', 'firstName lastName')
      .populate('recordedBy', 'firstName lastName')
      .populate('appointmentId', 'title start');
  }

  private shape(row: unknown) {
    const r = row as Payment & { _id: unknown };
    const patient = r.patientId as unknown as Populated | null;
    const appt = r.appointmentId as unknown as Populated | null | undefined;
    return {
      _id: String(r._id as string),
      patientId: patient ? String(patient._id as string) : null,
      patientName: nameOf(patient),
      appointment: appt
        ? {
            _id: String(appt._id as string),
            title: appt.title,
            start: appt.start,
          }
        : null,
      amount: r.amountPaise / 100,
      method: r.method,
      reference: r.reference ?? null,
      note: r.note ?? null,
      paidAt: r.paidAt,
      status: r.status,
      recordedBy: nameOf(r.recordedBy),
      voidedAt: r.voidedAt ?? null,
      voidReason: r.voidReason ?? null,
    };
  }
}
