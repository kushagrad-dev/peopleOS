import { Transform } from 'class-transformer';
import { IsBoolean, IsNotEmpty, IsString, MaxLength, ValidateIf } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;
export class PolicyDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(160)
  title!: string;
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(12000)
  content!: string;
}
export class AskDto {
  @Transform(trim) @IsString() @IsNotEmpty() @MaxLength(600)
  question!: string;
  @ValidateIf((_, value) => value !== undefined) @IsBoolean()
  useModel?: boolean;
}
export class AssistantSettingsDto {
  @IsBoolean()
  enabled!: boolean;
}
