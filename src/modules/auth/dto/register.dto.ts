
import {
  IsEmail,
  IsNotEmpty,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsUUID()
  tenantId!: string;//! tels TypeScript that this property will definitely be assigned a value, even though it's not initialized in the constructor. This is useful when using decorators like @IsUUID() that validate the property at runtime, but don't provide a default value.

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  fullName!: string;

  @IsEmail()
  @MaxLength(255)
  email!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}
