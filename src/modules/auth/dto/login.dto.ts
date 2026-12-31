
import {
  IsEmail, IsOptional, Matches,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class LoginDto {
  @IsUUID()
  tenantId!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @IsNotEmpty()
  @MinLength(8)
  @MaxLength(72)
  password!: string;

  @IsOptional()
  @Matches(/^(?:[0-9]{6}|[a-f0-9]{24})$/)
  code?: string;
}
