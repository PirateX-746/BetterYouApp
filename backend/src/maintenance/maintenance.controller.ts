import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  NotFoundException,
  Post,
  Put,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { timingSafeEqual } from 'node:crypto';
import { Throttle } from '@nestjs/throttler';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../common/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { Role } from '../common/role.enum';
import { MaintenanceService } from './maintenance.service';
import { DeployNoticeDto, UpdateMaintenanceDto } from './maintenance.dto';

function sameSecret(a: string, b: string): boolean {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/**
 * Read by every portal page (polled), so it is public and unthrottled. It
 * holds only the notice text an admin chose to show — nothing private.
 */
@Controller('maintenance')
export class MaintenanceController {
  constructor(
    private readonly maintenance: MaintenanceService,
    private readonly config: ConfigService,
  ) {}

  /**
   * The deploy workflow (GitHub Actions) announces a release before Railway
   * deploys it. Authenticated by the DEPLOY_NOTICE_TOKEN shared secret, not
   * a session. Disabled (404) when that variable isn't set.
   */
  @Public()
  @Throttle({ default: { ttl: 60_000, limit: 5 } })
  @Post('deploy-notice')
  @HttpCode(200)
  announceDeploy(
    @Headers('x-deploy-token') token: string | undefined,
    @Body() dto: DeployNoticeDto,
  ) {
    const secret = this.config.get<string>('DEPLOY_NOTICE_TOKEN');
    if (!secret) throw new NotFoundException();
    if (!token || !sameSecret(token, secret)) {
      throw new UnauthorizedException('Invalid deploy token');
    }
    return this.maintenance.announceDeploy(
      dto.leadMinutes ?? 15,
      dto.windowMinutes ?? 15,
      dto.message,
    );
  }

  @Public()
  @SkipThrottle()
  @Get()
  get() {
    return this.maintenance.get();
  }
}

/** Super admin: turn the notice on or off. Audited by AuditInterceptor. */
@Roles(Role.SUPER_ADMIN)
@Controller('admin/maintenance')
export class MaintenanceAdminController {
  constructor(private readonly maintenance: MaintenanceService) {}

  @Get()
  get() {
    return this.maintenance.get();
  }

  @Put()
  set(@Body() dto: UpdateMaintenanceDto) {
    return this.maintenance.set(dto);
  }
}
