import {
  IsEmail,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RegisterDto {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  @Matches(/\S/)
  displayName!: string;
  @IsEmail()
  @MaxLength(320)
  email!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  passwordConfirmation!: string;
}
