import {
  Injectable,
  UnauthorizedException,
  BadRequestException,
  Logger,
} from '@nestjs/common';
import { patientEmailsAllowed } from '../practices/patient-email-policy';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Document } from 'mongoose';
import * as bcrypt from 'bcrypt';
import { JwtService } from '@nestjs/jwt';
import { generateTempPassword } from '../common/temp-password';
import { EmailService } from '../email/email.service';
import {
  portalSignInUrl,
  renderTempPasswordEmail,
} from './password-reset-email';

import { LoginDto } from './dto/login.dto';
import { CreatePatientDto } from './dto/patient-signup.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ChangePasswordDto } from './dto/change-password.dto';
import {
  PlatformForgotPasswordDto,
  PlatformLoginDto,
} from './dto/platform-login.dto';

import { Patient } from '../patients/schemas/patient.schema';
import { Practitioner } from '../practitioners/schemas/practitioner.schema';
import {
  PlatformAdmin,
  PlatformAdminDocument,
} from '../platform-admins/schemas/platform-admin.schema';
import { Role, PRACTICE_MEMBER_ROLES } from '../common/role.enum';
import { AuditService } from '../audit/audit.service';

type UserDocument = (Patient | Practitioner) &
  Document & {
    password: string;
    role: string;
    firstName: string;
    lastName?: string;
    mustChangePassword: boolean;
    tempPasswordExpiresAt?: Date;
    resetPasswordHash?: string;
    resetPasswordExpiresAt?: Date;
  };

/** The hidden reset fields, which login must select explicitly. */
const RESET_FIELDS = '+resetPasswordHash +resetPasswordExpiresAt';

const SALT_ROUNDS = 10;

const TEMP_PASSWORD_TTL_MS = 60 * 60 * 1000; // 1 hour
const PLATFORM_MIN_PASSWORD_LENGTH = 12;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @InjectModel(Patient.name)
    private readonly patientModel: Model<Patient>,

    @InjectModel(Practitioner.name)
    private readonly practitionerModel: Model<Practitioner>,

    @InjectModel(PlatformAdmin.name)
    private readonly platformAdminModel: Model<PlatformAdminDocument>,

    private readonly jwtService: JwtService,

    private readonly email: EmailService,

    private readonly audit: AuditService,
  ) {}

  private getModelForRole(role: Role): Model<any> {
    if (role === Role.SUPER_ADMIN) return this.platformAdminModel;
    // Practice admins and staff live with the practitioners.
    return role === Role.PATIENT ? this.patientModel : this.practitionerModel;
  }

  /** Audits an account event; pass `failure` when it was refused. */
  private recordAuth(
    account: { _id: unknown; role: string },
    action: string,
    failure?: string,
  ) {
    const id = String(account._id as string);
    const { practiceId } = account as { practiceId?: unknown };
    const role = account.role as Role;
    void this.audit.record({
      practiceId: practiceId ? String(practiceId as string) : null,
      actorId: id,
      actorRole: role,
      action,
      entityType:
        role === Role.SUPER_ADMIN
          ? 'PlatformAdmin'
          : role === Role.PATIENT
            ? 'Patient'
            : 'Practitioner',
      entityId: id,
      ...(failure
        ? { outcome: 'failed' as const, statusCode: 401, reason: failure }
        : {}),
    });
  }

  /**
   * Audits a sign-out. The route is public (an expired session must still be
   * able to clear its cookie), so the account comes from the token itself; an
   * invalid or expired one records nothing.
   */
  async recordSignOut(token: string | null) {
    if (!token) return;
    try {
      const { sub, role } = this.jwtService.verify<{ sub: string; role: Role }>(
        token,
      );
      const account = (await this.getModelForRole(role)
        .findById(sub)
        .select('role practiceId')
        .lean()) as { _id: unknown; role: string } | null;
      if (account) this.recordAuth(account, 'auth.logout');
    } catch {
      // Not a live session: nothing to record.
    }
  }

  async patientSignup(dto: CreatePatientDto) {
    const existing = await this.patientModel.findOne({ email: dto.email });
    if (existing) {
      throw new BadRequestException('Email already exists');
    }

    const mrn = `MRN-${new Date().getFullYear()}-${Math.floor(
      1000 + Math.random() * 9000,
    )}`;

    const hashedPassword = await bcrypt.hash(dto.password, SALT_ROUNDS);

    const patient = await this.patientModel.create({
      ...dto,
      password: hashedPassword,
      mrn,
      role: 'patient',
      isActive: true,
    });

    this.logger.log(`New patient registered: ${String(patient._id)}`);

    return {
      message: 'Patient created successfully',
      id: patient._id,
    };
  }

  async login(loginDto: LoginDto) {
    const { email, password, role: rawRole } = loginDto;
    const role = rawRole as unknown as Role;

    if (!email || !password || !role) {
      throw new BadRequestException('Email, password and role are required');
    }

    const normalizedEmail = email.toLowerCase().trim();

    if (role !== Role.PATIENT && role !== Role.PRACTITIONER) {
      throw new UnauthorizedException('Invalid role selected');
    }

    let user: UserDocument | null;

    if (role === Role.PRACTITIONER) {
      user = (await this.practitionerModel
        .findOne({ email: normalizedEmail })
        .select(RESET_FIELDS)) as UserDocument | null;
    } else {
      user = (await this.patientModel
        .findOne({ email: normalizedEmail })
        .select(RESET_FIELDS)) as UserDocument | null;
    }

    if (!user) {
      throw new UnauthorizedException('Invalid credentials');
    }

    // Either the account's password or, after a forgot-password request,
    // the emailed temporary one (while it's still valid).
    const isPasswordValid = await bcrypt.compare(password, user.password);
    const usedResetPassword =
      !isPasswordValid &&
      !!user.resetPasswordHash &&
      !!user.resetPasswordExpiresAt &&
      user.resetPasswordExpiresAt.getTime() > Date.now() &&
      (await bcrypt.compare(password, user.resetPasswordHash));

    if (!isPasswordValid && !usedResetPassword) {
      this.recordAuth(user, 'auth.login', 'Wrong password');
      throw new UnauthorizedException('Invalid credentials');
    }

    // JwtStrategy rejects a disabled account on every request; refusing here
    // too keeps it from getting a token (and a half-working session) at all.
    if (user.isActive === false) {
      this.recordAuth(user, 'auth.login', 'Account is disabled');
      throw new UnauthorizedException('This account has been disabled');
    }

    // The "practitioner" portal serves every practice-member role (practice
    // admin, practitioner, staff) — not just the literal Role.PRACTITIONER
    // string. Matches CLINICAL_ROLES/isPractitioner() elsewhere: a practice
    // admin is a clinician too and must not be locked out of their own
    // practice's login because their role isn't spelled "practitioner".
    const actualRole = user.role as Role;
    const validPortal =
      role === Role.PATIENT
        ? actualRole === Role.PATIENT
        : (PRACTICE_MEMBER_ROLES as readonly Role[]).includes(actualRole);

    if (!validPortal) {
      this.recordAuth(user, 'auth.login', 'Wrong portal');
      throw new UnauthorizedException(
        'You are trying to access the wrong portal',
      );
    }

    if (usedResetPassword) {
      // The emailed password was used, so it was the account owner: only now
      // does it replace the old password, and they must choose a new one.
      user.password = user.resetPasswordHash!;
      user.mustChangePassword = true;
      user.tempPasswordExpiresAt = user.resetPasswordExpiresAt;
      user.resetPasswordHash = undefined;
      user.resetPasswordExpiresAt = undefined;
      await user.save();
      this.logger.log(`Reset password used for ${String(user._id)}`);
    } else if (user.resetPasswordHash) {
      // Signed in with the real password, so the owner didn't need the
      // reset (or didn't ask for it): cancel the emailed one.
      user.resetPasswordHash = undefined;
      user.resetPasswordExpiresAt = undefined;
      await user.save();
    }

    if (
      user.mustChangePassword &&
      user.tempPasswordExpiresAt &&
      user.tempPasswordExpiresAt.getTime() < Date.now()
    ) {
      this.recordAuth(user, 'auth.login', 'Temporary password expired');
      throw new UnauthorizedException(
        'Your temporary password has expired. Please request a new one.',
      );
    }

    const payload = {
      sub: user._id.toString(),
      role: user.role,
    };

    const accessToken = this.jwtService.sign(payload);

    this.logger.log(`User ${String(user._id)} logged in as ${user.role}`);

    const loginPracticeId = (user as unknown as { practiceId?: unknown })
      .practiceId;
    void this.audit.record({
      practiceId: loginPracticeId ? String(loginPracticeId as string) : null,
      actorId: user._id.toString(),
      actorRole: user.role as Role,
      action: 'auth.login',
      entityType: actualRole === Role.PATIENT ? 'Patient' : 'Practitioner',
      entityId: user._id.toString(),
      metadata: usedResetPassword ? { usedResetPassword: true } : {},
    });

    return {
      access_token: accessToken,
      id: user._id.toString(),
      role: user.role,
      name:
        actualRole === Role.PATIENT
          ? user.firstName
          : `${user.firstName} ${user.lastName ?? ''}`.trim(),
      mustChangePassword: !!user.mustChangePassword,
    };
  }

  /**
   * Platform console sign-in.
   *
   * Separate from `login()` on purpose: platform admins live in their own
   * collection, carry no practice, and must never be reachable through the
   * practice login (or vice versa). A practitioner's credentials will not
   * authenticate here because this only ever looks in `platformadmins`.
   */
  async platformLogin(dto: PlatformLoginDto) {
    const normalizedEmail = dto.email.toLowerCase().trim();

    const admin = await this.platformAdminModel
      .findOne({ email: normalizedEmail })
      .select('+password +resetPasswordHash +resetPasswordExpiresAt')
      .exec();

    // Same generic message either way — this endpoint must not reveal
    // whether a given address is a platform account.
    if (!admin) {
      this.logger.warn('Platform login attempt for unknown email');
      throw new UnauthorizedException('Invalid credentials');
    }

    // The account's password or, after a forgot-password request, the
    // emailed temporary one while it's still valid — as in login().
    const valid = await bcrypt.compare(dto.password, admin.password);
    const usedResetPassword =
      !valid &&
      !!admin.resetPasswordHash &&
      !!admin.resetPasswordExpiresAt &&
      admin.resetPasswordExpiresAt.getTime() > Date.now() &&
      (await bcrypt.compare(dto.password, admin.resetPasswordHash));

    if (!valid && !usedResetPassword) {
      this.logger.warn(`Failed platform login for ${admin._id.toString()}`);
      this.recordAuth(admin, 'auth.platform_login', 'Wrong password');
      throw new UnauthorizedException('Invalid credentials');
    }

    if (!admin.isActive) {
      throw new UnauthorizedException('This account has been disabled');
    }

    const update: Record<string, unknown> = { lastLoginAt: new Date() };
    if (usedResetPassword) {
      // Proven by the emailed password: only now does it replace the old
      // one, and a new password must be chosen before anything else.
      update.password = admin.resetPasswordHash;
      update.mustChangePassword = true;
      update.tempPasswordExpiresAt = admin.resetPasswordExpiresAt;
      update.$unset = { resetPasswordHash: 1, resetPasswordExpiresAt: 1 };
      admin.mustChangePassword = true;
      this.logger.log(
        `Reset password used for platform admin ${admin._id.toString()}`,
      );
    } else if (admin.resetPasswordHash) {
      // Signed in with the real password: cancel the emailed one.
      update.$unset = { resetPasswordHash: 1, resetPasswordExpiresAt: 1 };
    }

    if (
      !usedResetPassword &&
      admin.mustChangePassword &&
      admin.tempPasswordExpiresAt &&
      admin.tempPasswordExpiresAt.getTime() < Date.now()
    ) {
      throw new UnauthorizedException(
        'Your temporary password has expired. Please request a new one.',
      );
    }

    await this.platformAdminModel.updateOne({ _id: admin._id }, update).exec();

    const accessToken = this.jwtService.sign({
      sub: admin._id.toString(),
      role: Role.SUPER_ADMIN,
      // Explicit: a platform admin belongs to no practice.
      practiceId: null,
    });

    this.logger.log(`Platform admin ${admin._id.toString()} signed in`);

    void this.audit.record({
      practiceId: null,
      actorId: admin._id.toString(),
      actorRole: Role.SUPER_ADMIN,
      action: 'auth.platform_login',
      entityType: 'PlatformAdmin',
      entityId: admin._id.toString(),
    });

    return {
      access_token: accessToken,
      id: admin._id.toString(),
      role: Role.SUPER_ADMIN,
      name: admin.name,
      mustChangePassword: !!admin.mustChangePassword,
    };
  }

  async forgotPassword(dto: ForgotPasswordDto) {
    const role = dto.role as unknown as Role;
    const normalizedEmail = dto.email.toLowerCase().trim();
    const model = this.getModelForRole(role);

    const user = (await model.findOne({
      email: normalizedEmail,
    })) as UserDocument | null;

    // Always return a generic response so this endpoint can't be used to
    // enumerate which emails have accounts.
    const genericResponse = {
      message:
        "If an account exists for that email, we've emailed it a temporary password.",
    };

    if (!user) {
      this.logger.warn(`Forgot-password requested for unknown ${role} email`);
      return genericResponse;
    }

    // Stored beside the current password, not over it: anyone can make this
    // request for any email, so it must not lock the owner out. The current
    // password keeps working; the emailed one only takes over when used.
    const tempPassword = generateTempPassword();
    await model.updateOne(
      { _id: user._id },
      {
        $set: {
          resetPasswordHash: await bcrypt.hash(tempPassword, SALT_ROUNDS),
          resetPasswordExpiresAt: new Date(Date.now() + TEMP_PASSWORD_TTL_MS),
        },
      },
    );

    this.logger.log(`Reset password issued for ${role} ${user._id.toString()}`);
    this.recordAuth(user, 'auth.password_reset_requested');

    // Not awaited: the response must take the same time whether or not the
    // account exists, or its latency would reveal which emails are registered.
    const userId = user._id.toString();
    const practiceId = (user as unknown as { practiceId?: unknown }).practiceId;
    void (async () =>
      role !== Role.PATIENT ||
      (await patientEmailsAllowed(model.db, practiceId)))()
      .then((allowed) => {
        if (!allowed) {
          this.logger.log(
            `Skipped temporary-password email for patient ${userId}: patient emails are off for the practice`,
          );
          return;
        }
        return this.email.send({
          to: normalizedEmail,
          ...renderTempPasswordEmail({
            firstName: user.firstName,
            tempPassword,
            validForMinutes: TEMP_PASSWORD_TTL_MS / 60_000,
            signInUrl: portalSignInUrl(
              role === Role.PATIENT ? 'patient' : 'practitioner',
            ),
          }),
        });
      })
      .catch((err: unknown) =>
        this.logger.error(
          `Failed to email temporary password to ${role} ${userId}`,
          err instanceof Error ? err.stack : String(err),
        ),
      );

    // Dev-only fallback for when no email provider is configured: the temp
    // password is "simulated" by returning it directly in the response.
    // Gated on two independent env vars, not just NODE_ENV — a production
    // deploy that forgets to set NODE_ENV is still safe unless someone has
    // *also* explicitly opted into the echo, which nobody does by accident.
    const devEchoAllowed =
      !this.email.enabled &&
      process.env.NODE_ENV !== 'production' &&
      process.env.ALLOW_DEV_PASSWORD_RESET_ECHO === 'true';

    if (!devEchoAllowed) {
      return genericResponse;
    }

    return {
      ...genericResponse,
      devTempPassword: tempPassword,
      devNote:
        'DEV ONLY: returned because ALLOW_DEV_PASSWORD_RESET_ECHO=true. Never set this in production.',
    };
  }

  /**
   * Platform console forgot-password. Same temporary-password flow as
   * forgotPassword(), but only ever looks in `platformadmins` and links to
   * the console sign-in. No dev echo: a platform account is too powerful.
   */
  async platformForgotPassword(dto: PlatformForgotPasswordDto) {
    const normalizedEmail = dto.email.toLowerCase().trim();
    const genericResponse = {
      message:
        "If an account exists for that email, we've emailed it a temporary password.",
    };

    const admin = await this.platformAdminModel
      .findOne({ email: normalizedEmail })
      .exec();
    if (!admin || !admin.isActive) {
      this.logger.warn(
        'Platform forgot-password for unknown or disabled email',
      );
      return genericResponse;
    }

    const tempPassword = generateTempPassword();
    await this.platformAdminModel
      .updateOne(
        { _id: admin._id },
        {
          $set: {
            resetPasswordHash: await bcrypt.hash(tempPassword, SALT_ROUNDS),
            resetPasswordExpiresAt: new Date(Date.now() + TEMP_PASSWORD_TTL_MS),
          },
        },
      )
      .exec();

    const adminId = admin._id.toString();
    this.logger.log(`Reset password issued for platform admin ${adminId}`);
    this.recordAuth(admin, 'auth.password_reset_requested');

    // Not awaited, so response time doesn't reveal whether the account exists.
    this.email
      .send({
        to: normalizedEmail,
        ...renderTempPasswordEmail({
          firstName: admin.name,
          tempPassword,
          validForMinutes: TEMP_PASSWORD_TTL_MS / 60_000,
          signInUrl: portalSignInUrl('admin'),
        }),
      })
      .catch((err: unknown) =>
        this.logger.error(
          `Failed to email temporary password to platform admin ${adminId}`,
          err instanceof Error ? err.stack : String(err),
        ),
      );

    return genericResponse;
  }

  async changePassword(userId: string, role: Role, dto: ChangePasswordDto) {
    // A platform account can see every practice, so it keeps the stricter
    // minimum migration 002 applies when creating one.
    if (
      role === Role.SUPER_ADMIN &&
      dto.newPassword.length < PLATFORM_MIN_PASSWORD_LENGTH
    ) {
      throw new BadRequestException(
        `Platform admin passwords must be at least ${PLATFORM_MIN_PASSWORD_LENGTH} characters`,
      );
    }

    const model = this.getModelForRole(role);
    const user = (await model
      .findById(userId)
      .select('+password')) as UserDocument | null;

    if (!user) {
      throw new UnauthorizedException('Account not found');
    }

    // A session alone must not be enough to take over the account. 400, not
    // 401: the web client treats 401 as "signed out".
    if (!user.mustChangePassword) {
      const matches =
        !!dto.currentPassword &&
        (await bcrypt.compare(dto.currentPassword, user.password));
      if (!matches) {
        throw new BadRequestException('Current password is incorrect');
      }
    }

    user.password = await bcrypt.hash(dto.newPassword, SALT_ROUNDS);
    user.mustChangePassword = false;
    user.tempPasswordExpiresAt = undefined;
    await user.save();
    // A reset requested earlier must not outlive a password the owner chose.
    await model.updateOne(
      { _id: user._id },
      { $unset: { resetPasswordHash: 1, resetPasswordExpiresAt: 1 } },
    );

    this.logger.log(`Password changed for ${role} ${user._id.toString()}`);
    this.recordAuth(user, 'auth.password_changed');

    return { message: 'Password updated successfully' };
  }
}
