import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { Request } from 'express';
import { Observable, tap } from 'rxjs';
import type { AuthUser } from '../common/auth-user';
import { AuditService } from './audit.service';
import { SKIP_AUDIT_KEY } from './skip-audit.decorator';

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
  invitations: ['invitation', 'Invitation'],
  practice: ['practice', 'Practice'],
  admin: ['admin', 'Platform'],
};

const DEFAULT_VERB: Record<string, string> = {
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

/**
 * Writes an audit entry for every successful write (POST / PUT / PATCH /
 * DELETE) made by a signed-in user, so the platform log reflects everyday
 * practice activity without each service having to remember to record it.
 *
 * Records the action, the entity type and its id only — never the request
 * or response body (see the AuditLog schema: no clinical content).
 *
 * Failed requests are not recorded, and routes marked @SkipAudit() are left
 * to record their own, more specific entries.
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
    if (!WRITE_METHODS.has(req.method)) return next.handle();

    const skip = this.reflector.getAllAndOverride<boolean>(SKIP_AUDIT_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (skip) return next.handle();

    return next.handle().pipe(
      tap((result) => {
        const user = req.user;
        if (!user?.userId || !user.role) return;
        void this.recordFor(req, user, result);
      }),
    );
  }

  private recordFor(
    req: Request & { user?: AuthUser },
    user: AuthUser,
    result: unknown,
  ) {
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
      Object.values(params)[0] ??
      '—';

    // Which patient the action concerned, when the route says so — an id,
    // not patient data.
    const metadata: Record<string, unknown> = {};
    if (params.patientId && params.patientId !== entityId) {
      metadata.patientId = params.patientId;
    }

    return this.audit.record({
      practiceId: user.practiceId ?? null,
      actorId: user.userId,
      actorRole: user.role,
      action: `${actionBase}.${verb}`,
      entityType,
      entityId: String(entityId),
      metadata,
    });
  }
}
