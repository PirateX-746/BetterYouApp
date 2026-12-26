import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Role } from '../common/role.enum';
import { currentRequestIp } from '../common/request-ip';
import { AuditLog, AuditLogDocument } from './schemas/audit-log.schema';

export interface AuditInput {
  practiceId?: string | null;
  actorId: string;
  actorRole: Role;
  action: string;
  entityType: string;
  entityId: string;
  metadata?: Record<string, unknown>;
  /** Defaults to 'success'. */
  outcome?: 'success' | 'failed';
  statusCode?: number;
  reason?: string;
  ipAddress?: string;
}

export interface AuditQuery {
  page: number;
  limit: number;
  role?: Role;
  outcome?: 'success' | 'failed';
  /** Matches action, entity type or entity id. */
  q?: string;
  /** Actors whose name matched `q`, included alongside the text match. */
  actorIds?: Types.ObjectId[];
}

const escapeRegex = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

@Injectable()
export class AuditService {
  private readonly logger = new Logger(AuditService.name);

  constructor(
    @InjectModel(AuditLog.name)
    private readonly auditModel: Model<AuditLogDocument>,
  ) {}

  /** key → when it may be recorded again. See recordOnce(). */
  private readonly recent = new Map<string, number>();

  /**
   * Writes an audit entry.
   *
   * Never throws into the caller: failing to record an audit line must not
   * roll back the action the user actually asked for. A write failure is
   * logged loudly instead.
   *
   * Callers must pass non-clinical metadata only — see the schema comment.
   */
  async record(input: AuditInput): Promise<void> {
    try {
      await this.auditModel.create({
        practiceId: input.practiceId
          ? new Types.ObjectId(input.practiceId)
          : null,
        actorId: new Types.ObjectId(input.actorId),
        actorRole: input.actorRole,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        metadata: input.metadata ?? {},
        outcome: input.outcome ?? 'success',
        statusCode: input.statusCode,
        reason: input.reason?.slice(0, 300),
        ipAddress: input.ipAddress ?? currentRequestIp(),
      });
    } catch (err) {
      this.logger.error(
        `Failed to write audit entry "${input.action}": ${(err as Error).message}`,
      );
    }
  }

  async listForPractice(practiceId: string, limit = 100) {
    return this.auditModel
      .find({ practiceId: new Types.ObjectId(practiceId) })
      .sort({ createdAt: -1 })
      .limit(limit)
      .exec();
  }

  /**
   * Like record(), but the same actor + action + entity + outcome is written
   * at most once per window. For things that repeat by themselves (autosave,
   * a client retrying a failing request) and would bury everything else.
   */
  async recordOnce(input: AuditInput, windowMs: number): Promise<void> {
    const now = Date.now();
    const key = [
      input.actorId,
      input.action,
      input.entityId,
      input.outcome ?? 'success',
      input.statusCode ?? '',
      input.reason ?? '',
    ].join('|');
    if ((this.recent.get(key) ?? 0) > now) return;
    if (this.recent.size > 5000) {
      for (const [k, until] of this.recent) {
        if (until <= now) this.recent.delete(k);
      }
    }
    this.recent.set(key, now + windowMs);
    await this.record(input);
  }

  /** One page of the platform log, newest first, plus the matching total. */
  async listPlatform(query: AuditQuery) {
    const filter: Record<string, unknown> = {};
    if (query.role) filter.actorRole = query.role;
    if (query.outcome === 'failed') filter.outcome = 'failed';
    // Older entries have no outcome; they were all successes.
    if (query.outcome === 'success') filter.outcome = { $ne: 'failed' };
    if (query.q) {
      const re = new RegExp(escapeRegex(query.q), 'i');
      filter.$or = [
        { action: re },
        { entityType: re },
        { entityId: re },
        ...(query.actorIds?.length
          ? [{ actorId: { $in: query.actorIds } }]
          : []),
      ];
    }
    const [items, total] = await Promise.all([
      this.auditModel
        .find(filter)
        .sort({ createdAt: -1, _id: -1 })
        .skip((query.page - 1) * query.limit)
        .limit(query.limit)
        .lean()
        .exec(),
      this.auditModel.countDocuments(filter).exec(),
    ]);
    return { items, total };
  }
}
