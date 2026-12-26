import {
  CallHandler,
  ExecutionContext,
  HttpException,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { AuthUser } from '../common/auth-user';
import { AuditService, type AuditInput } from './audit.service';
import { SKIP_AUDIT_KEY } from './skip-audit.decorator';

/** A client retrying the same failing request logs once per this window. */
const FAILURE_WINDOW_MS = 60_000;

const WRITE_METHODS = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

/** Controller prefix → [action prefix, entity type]. */
const RESOURCES: Record<string, [string, string]> = {
  patients: ['patient', 'Patient'],
  practitioners: ['practitioner', 'Practitioner'],
  appointments: ['appointment', 'Appointment'],
  'appointment-types': ['appointment_type', 'AppointmentType'],
  availability: ['availability', 'Availability'],
  'progress-notes': ['progress_note', 'ProgressNote'],
  'treatment-plans': ['treatment_plan', 'TreatmentPlan'],
  'follow-up-notes': ['follow_up_note', 'FollowUpNote'],
  'patient-medications': ['patient_medication', 'PatientMedication'],
  medications: ['medication', 'Medication'],
  'session-assessments': ['session_assessment', 'SessionAssessment'],
  documents: ['document', 'MedicalDocument'],
  support: ['support', 'SupportTicket'],
  payments: ['payment', 'Payment'],
  invitations: ['invitation', 'Invitation'],
  practice: ['practice', 'Practice'],
  admin: ['admin', 'Platform'],
  auth: ['auth', 'Account'],
  chat: ['chat', 'Conversation'],
};

const DEFAULT_VERB: Record<string, string> = {
  GET: 'viewed',
  POST: 'created',
  PUT: 'updated',
  PATCH: 'updated',
  DELETE: 'deleted',
};

const snake = (s: string) => s.replace(/-/g, '_');

function idOf(value: unknown): string | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const v = value as { _id?: unknown; id?: unknown };
  const id = v._id ?? v.id;
  // ObjectId or string; both stringify to the hex id.
  return id === undefined || id === null ? undefined : String(id as string);
}

/** What went wrong, mirroring how AllExceptionsFilter answers the client. */
export function failureOf(err: unknown): { status: number; reason: string } {
  if (err instanceof HttpException) {
    const res = err.getResponse();
    const message =
      typeof res === 'string'
        ? res
        : (res as { message?: string | string[] }).message;
    return {
      status: err.getStatus(),
      reason: Array.isArray(message)
        ? message.join(', ')
        : (message ?? err.message),
    };
  }
  // Raw errors can quote stored values (e.g. a duplicate email), so only a
  // fixed description is kept; the full error is in the server log.
  const e = err as { code?: number; name?: string; type?: string } | null;
  if (e?.type === 'entity.too.large')
    return { status: 413, reason: 'Request is too large' };
  if (e?.code === 11000)
    return {
      status: 409,
      reason: 'A record with this information already exists',
    };
  if (e?.name === 'CastError') return { status: 400, reason: 'Invalid id' };
  return {
    status: 500,
    reason: `Server error (${e?.name ?? 'unknown'})`,
  };
}

/** Sent along with an edit, but not something the user changed. */
const NOT_A_CHANGE = new Set([
  'status',
  'revision',
  'patientId',
  'practitionerId',
]);

/** Non-clinical detail about a write: field names, and a status change. */
function changeDetail(req: Request): Record<string, unknown> {
  const body = req.body as Record<string, unknown> | undefined;
  if (!body || typeof body !== 'object') return {};
  const detail: Record<string, unknown> = {};
  if (typeof body.status === 'string' && /^[a-z_-]{1,30}$/.test(body.status)) {
    detail.status = body.status;
  }
  if (req.method === 'PATCH' || req.method === 'PUT') {
    const fields = Object.keys(body)
      .filter((k) => /^\w{1,40}$/.test(k) && !NOT_A_CHANGE.has(k))
      .slice(0, 20);
    if (fields.length) detail.fields = fields;
  }
  return detail;
}

/**
 * Writes an audit entry for every successful write (POST / PUT / PATCH /
 * DELETE) made by a signed-in user, so the platform log reflects everyday
 * practice activity without each service having to remember to record it.
 *
 * Records the action, the entity type and id, and the NAMES of changed
 * fields — never their values (see the AuditLog schema: no clinical content).
 *
 * Failed writes are recorded too, with the status and reason, so a problem a
 * practitioner ran into can be seen and fixed; so are reads that crashed
 * (5xx). Routes marked @SkipAudit() record their own successes, but their
 * failures are still recorded here.
 */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly audit: AuditService,
    private readonly reflector: Reflector,
  ) {}

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    if (context.getType() !== 'http') return next.handle();

    const req = context
      .switchToHttp()
      .getRequest<Request & { user?: AuthUser }>();
    const isWrite = WRITE_METHODS.has(req.method);

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);

    return next.handle().pipe(
      tap({
        next: (result) => {
          const user = req.user;
          if (!isWrite || skip || !user?.userId || !user.role) return;
          void this.audit.record(this.entryFor(req, user, result));
        },
        error: (err: unknown) => {
          const user = req.user;
          if (!user?.userId || !user.role) return;
          const { status, reason } = failureOf(err);
          if (!isWrite && status < 500) return;
          const entry = this.entryFor(req, user, undefined);
          void this.audit.recordOnce(
            {
              ...entry,
              outcome: 'failed',
              statusCode: status,
              // Attachment errors quote the file's name, which may be a
              // patient's; the status is enough there.
              reason: entry.entityType === 'SupportTicket' ? undefined : reason,
            },
            FAILURE_WINDOW_MS,
          );
        },
      }),
    );
  }

  private entryFor(
    req: Request & { user?: AuthUser },
    user: AuthUser,
    result: unknown,
  ): AuditInput {
    // Route pattern, e.g. "/appointments/:id/status" (never the raw URL, so
    // query strings and ids don't end up in the action name).
    const pattern = String(
      (req.route as { path?: string } | undefined)?.path ?? req.path,
    );
    const segments = pattern.split('/').filter(Boolean);
    const prefix = segments[0] ?? 'unknown';
    const [actionBase, entityType] = RESOURCES[prefix] ?? [
      snake(prefix),
      prefix,
    ];

    // Literal sub-path segments name the action ("check-in", "status");
    // a plain create/update/delete takes the verb from the method.
    const rest = segments.slice(1).filter((s) => !s.startsWith(':'));
    const verb = rest.length
      ? rest.map(snake).join('.') + (req.method === 'DELETE' ? '.deleted' : '')
      : DEFAULT_VERB[req.method];

    const params = req.params ?? {};
    const entityId =
      params.id ??
      idOf(result) ??
      params.patientId ??
      (prefix === 'practice' ? user.practiceId : undefined) ??
      (rest[0] === 'me' || prefix === 'auth' ? user.userId : undefined) ??
      Object.values(params)[0] ??
      '—';

    // Which patient the action concerned, when the route says so — an id,
    // not patient data.
    const metadata: Record<string, unknown> = changeDetail(req);
    if (params.patientId && params.patientId !== entityId) {
      metadata.patientId = params.patientId;
    }

    return {
      practiceId: user.practiceId ?? null,
      actorId: user.userId,
      actorRole: user.role,
      action: `${actionBase}.${verb}`,
      entityType,
      entityId: String(entityId),
      metadata,
    };
  }
}
