import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsDateString,
  IsInt,
  IsOptional,
  Max,
  Min,
  IsString,
  MaxLength,
} from 'class-validator';

const trim = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
const blankToNull = ({ value }: { value: unknown }) =>
  value === '' ? null : value;

export class UpdateMaintenanceDto {
  @IsBoolean()
  active: boolean;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  message?: string;

  @IsOptional()
  @Transform(blankToNull)
  @IsDateString()
  startsAt?: string | null;

  @IsOptional()
  @Transform(blankToNull)
  @IsDateString()
  endsAt?: string | null;
}

/** Body of the deploy workflow's call. */
export class DeployNoticeDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(120)
  leadMinutes?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(120)
  windowMinutes?: number;

  @IsOptional()
  @Transform(trim)
  @IsString()
  @MaxLength(500)
  message?: string;
}
