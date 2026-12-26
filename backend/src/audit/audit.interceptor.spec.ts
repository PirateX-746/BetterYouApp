import {
  BadRequestException,
  type CallHandler,
  type ExecutionContext,
} from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import { lastValueFrom, of, throwError } from 'rxjs';
import { Role } from '../common/role.enum';
import { AuditInterceptor, failureOf } from './audit.interceptor';
import type { AuditService } from './audit.service';

const user = { userId: 'u1', role: Role.PRACTITIONER, practiceId: 'p1' };

function setup(req: Record<string, unknown>, skip = false) {
  const audit = { record: jest.fn(), recordOnce: jest.fn() };
  const interceptor = new AuditInterceptor(
    audit as unknown as AuditService,
    { getAllAndOverride: () => skip } as unknown as Reflector,
  );
  const context = {
    getType: () => 'http',
    getHandler: () => undefined,
    getClass: () => undefined,
    switchToHttp: () => ({ getRequest: () => ({ user, params: {}, ...req }) }),
  } as unknown as ExecutionContext;
  const run = (handler: CallHandler) =>
    lastValueFrom(interceptor.intercept(context, handler));
  return { audit, run };
}

const fail = (err: unknown): CallHandler => ({
  handle: () => throwError(() => err),
});
const succeed = (value: unknown): CallHandler => ({ handle: () => of(value) });

describe('AuditInterceptor', () => {
  const editPatient = {
    method: 'PATCH',
    route: { path: '/patients/:id' },
    params: { id: 'pt1' },
    body: { allergies: 'Codeine' },
  };

  it('records field names of an edit, never their values', async () => {
    const { audit, run } = setup(editPatient);
    await run(succeed({}));
    expect(audit.record).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'patient.updated',
        entityId: 'pt1',
        metadata: { fields: ['allergies'] },
      }),
    );
    expect(JSON.stringify(audit.record.mock.calls)).not.toContain('Codeine');
  });

  it('records a failed write with status and reason, and rethrows', async () => {
    const { audit, run } = setup(editPatient);
    await expect(run(fail(new BadRequestException('Nope')))).rejects.toThrow(
      'Nope',
    );
    expect(audit.recordOnce).toHaveBeenCalledWith(
      expect.objectContaining({
        outcome: 'failed',
        statusCode: 400,
        reason: 'Nope',
      }),
      expect.any(Number),
    );
  });

  it('@SkipAudit hides successes but not failures', async () => {
    const { audit, run } = setup(editPatient, true);
    await run(succeed({}));
    expect(audit.record).not.toHaveBeenCalled();
    await run(fail(new BadRequestException())).catch(() => undefined);
    expect(audit.recordOnce).toHaveBeenCalledTimes(1);
  });

  it('records a read only when the server crashed', async () => {
    const { audit, run } = setup({ ...editPatient, method: 'GET' });
    await run(succeed({}));
    await run(fail(new BadRequestException())).catch(() => undefined);
    expect(audit.recordOnce).not.toHaveBeenCalled();
    await run(fail(new Error('boom'))).catch(() => undefined);
    expect(audit.recordOnce).toHaveBeenCalledTimes(1);
  });

  it('keeps raw error text (which can quote data) out of the reason', () => {
    expect(failureOf(new Error('dup key mira@example.com')).reason).toBe(
      'Server error (Error)',
    );
    expect(failureOf({ code: 11000, message: 'mira@example.com' })).toEqual({
      status: 409,
      reason: 'A record with this information already exists',
    });
  });
});
