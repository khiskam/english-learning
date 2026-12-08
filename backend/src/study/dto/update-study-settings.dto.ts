import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';

export class UpdateStudySettingsDto {
  @IsOptional() @IsInt() @Min(0) @Max(9999) newCardsPerDay?: number | null;
  @IsOptional() @IsInt() @Min(0) @Max(9999) reviewsPerDay?: number | null;
  @IsOptional() @IsInt() @Min(1) @Max(100) sessionSize?: number | null;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(180, { each: true })
  learningSteps?: number[] | null;
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(20)
  @IsInt({ each: true })
  @Min(1, { each: true })
  @Max(180, { each: true })
  relearningSteps?: number[] | null;
  @IsOptional() @IsInt() @Min(1) @Max(36500) graduatingIntervalDays?:
    number | null;
  @IsOptional() @IsInt() @Min(1) @Max(36500) easyIntervalDays?: number | null;
  @IsOptional() @IsIn(['added', 'random']) newOrder?: 'added' | 'random' | null;
  @IsOptional() @IsBoolean() newAfterReviewLimit?: boolean | null;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsInt() @Min(0) @Max(23) dayStartHour?: number;
}
