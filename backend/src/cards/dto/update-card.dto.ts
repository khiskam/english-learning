import {
  IsOptional,
  IsString,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class UpdateCardDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  @Matches(/\S/)
  word?: string;
  @IsOptional() @IsString() @MaxLength(1000) definition?: string | null;
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(300)
  @Matches(/\S/)
  translation?: string;
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  @Matches(/\S/)
  exampleEn?: string;
  @IsOptional() @IsString() @MaxLength(1000) exampleRu?: string | null;
}
