import { SetMetadata } from '@nestjs/common';

export const SKIP_AUDIT_KEY = 'skipAudit';

/**
 * Opts a route (or a whole controller) out of the automatic audit entry
 * written by AuditInterceptor. Use it where the service already records a
 * more specific entry itself, or for writes that are noise rather than
 * consequential actions (chat messages, previews).
 *
 * `@SkipAudit(false)` on a handler re-enables it under a skipped controller.
 */
export const SkipAudit = (skip = true) => SetMetadata(SKIP_AUDIT_KEY, skip);
