import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateCardDto {
  @IsUUID() deckId!: string;
  @IsString() @MinLength(1) @MaxLength(300) @Matches(/\S/) word!: string;
  @IsOptional() @IsString() @MaxLength(1000) definition?: string;
  @IsString() @MinLength(1) @MaxLength(300) @Matches(/\S/) translation!: string;
  @IsString() @MinLength(1) @MaxLength(1000) @Matches(/\S/) exampleEn!: string;
  @IsOptional() @IsString() @MaxLength(1000) exampleRu?: string;
}
