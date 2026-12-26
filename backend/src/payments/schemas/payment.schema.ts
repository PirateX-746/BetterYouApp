import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Types } from 'mongoose';

export enum PaymentMethod {
  UPI = 'upi',
  CARD = 'card',
  CASH = 'cash',
}

export enum PaymentStatus {
  RECEIVED = 'received',
  VOID = 'void',
}

/**
 * A payment the practice collected itself and wrote down. No gateway is
 * involved: nothing here charges anyone.
 *
 * Payments are never edited or deleted. A mistake is voided (with a reason)
 * and recorded again, so the day's takings can always be explained.
 */
@Schema({ timestamps: true, collection: 'payments' })
export class Payment {
  @Prop({ type: Types.ObjectId, ref: 'Practice', required: true })
  practiceId: Types.ObjectId;

  @Prop({ type: Types.ObjectId, ref: 'Patient', required: true })
  patientId: Types.ObjectId;

  /** The visit it was for, when collected from an appointment. */
  @Prop({ type: Types.ObjectId, ref: 'Appointment' })
  appointmentId?: Types.ObjectId;

  /** Whole paise, so totals never pick up floating-point error. */
  @Prop({ type: Number, required: true, min: 1 })
  amountPaise: number;

  @Prop({ type: String, enum: Object.values(PaymentMethod), required: true })
  method: PaymentMethod;

  /** UPI / card-terminal transaction number. Never a card number. */
  @Prop() reference?: string;

  @Prop() note?: string;

  @Prop({ type: Date, required: true })
  paidAt: Date;

  @Prop({
    type: String,
    enum: Object.values(PaymentStatus),
    default: PaymentStatus.RECEIVED,
  })
  status: PaymentStatus;

  @Prop({ type: Types.ObjectId, ref: 'Practitioner', required: true })
  recordedBy: Types.ObjectId;

  @Prop({ type: Date }) voidedAt?: Date;
  @Prop({ type: Types.ObjectId, ref: 'Practitioner' })
  voidedBy?: Types.ObjectId;
  @Prop() voidReason?: string;

  /** Made by the client per form, so a retried save can't record it twice. */
  @Prop({ required: true })
  requestId: string;

  createdAt?: Date;
}

export type PaymentDocument = Payment & Document;
export const PaymentSchema = SchemaFactory.createForClass(Payment);

PaymentSchema.index({ practiceId: 1, requestId: 1 }, { unique: true });
PaymentSchema.index({ practiceId: 1, paidAt: -1 });
PaymentSchema.index({ practiceId: 1, appointmentId: 1 });
PaymentSchema.index({ practiceId: 1, patientId: 1, paidAt: -1 });
