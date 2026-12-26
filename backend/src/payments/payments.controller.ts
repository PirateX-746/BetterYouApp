import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { Roles } from '../auth/decorators/roles.decorator';
import type { AuthedRequest } from '../common/auth-user';
import { PRACTICE_MEMBER_ROLES } from '../common/role.enum';
import {
  CreatePaymentDto,
  ListPaymentsQuery,
  VoidPaymentDto,
} from './dto/payment.dto';
import { PaymentsService } from './payments.service';

// Anyone at the practice may take a payment (reception included).
@Roles(...PRACTICE_MEMBER_ROLES)
@Controller('payments')
export class PaymentsController {
  constructor(private readonly payments: PaymentsService) {}

  @Post()
  create(@Body() dto: CreatePaymentDto, @Req() req: AuthedRequest) {
    return this.payments.create(dto, req.user);
  }

  @Get()
  list(@Query() query: ListPaymentsQuery, @Req() req: AuthedRequest) {
    return this.payments.list(query, req.user.practiceId ?? null);
  }

  @Post(':id/void')
  @HttpCode(200)
  void(
    @Param('id') id: string,
    @Body() dto: VoidPaymentDto,
    @Req() req: AuthedRequest,
  ) {
    return this.payments.void(id, dto.reason, req.user);
  }
}
