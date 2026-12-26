import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsEnum,
  IsMongoId,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateBy,
} from 'class-validator';
import { PaymentMethod } from '../schemas/payment.schema';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;

/** 13–19 digits (spaces/dashes allowed) is a card number; those must never be stored. */
export const looksLikeCardNumber = (value: string) =>
  /(?:\d[ -]?){13,19}/.test(value);

const NotACardNumber = () =>
  ValidateBy({
    name: 'notACardNumber',
    validator: {
      validate: (v: unknown) =>
        typeof v !== 'string' || !looksLikeCardNumber(v),
      defaultMessage: () =>
        'Do not enter a card number. Use the transaction number from the receipt.',
    },
  });

export class CreatePaymentDto {
  @IsMongoId({ message: 'Choose a patient' })
  patientId: string;

  @IsOptional()
  @IsMongoId()
  appointmentId?: string;

  /** Rupees, at most two decimals. */
  @IsNumber(
    { maxDecimalPlaces: 2 },
    { message: 'Enter an amount with at most 2 decimals' },
  )
  @Min(1, { message: 'Amount must be at least ₹1' })
  @Max(1_000_000, { message: 'Amount cannot exceed ₹10,00,000' })
  amount: number;

  @IsEnum(PaymentMethod, { message: 'Choose UPI, card or cash' })
  method: PaymentMethod;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(60)
  @NotACardNumber()
  reference?: string;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(300)
  @NotACardNumber()
  note?: string;

  @IsDateString()
  paidAt: string;

  @IsUUID()
  requestId: string;
}

export class ListPaymentsQuery {
  @IsOptional() @IsMongoId() patientId?: string;
  @IsOptional() @IsMongoId() appointmentId?: string;
  /** Inclusive start / exclusive end of paidAt. */
  @IsOptional() @IsDateString() from?: string;
  @IsOptional() @IsDateString() to?: string;
}

export class VoidPaymentDto {
  @Transform(trim)
  @IsString()
  @MinLength(3, { message: 'Give a short reason' })
  @MaxLength(200)
  reason: string;
}
