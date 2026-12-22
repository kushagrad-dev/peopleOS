
import {
  IsNotEmpty,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(128)
  invitationToken!: string;

  @IsString()
  @MinLength(8)
  @MaxLength(72)
  password!: string;
}
