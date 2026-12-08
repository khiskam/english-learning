import { IsEnum, IsInt, IsUUID, Min } from 'class-validator';
import { Rating } from '../../generated/prisma/client';

export class SubmitReviewDto {
  @IsEnum(Rating) rating!: Rating;
  @IsInt() @Min(0) expectedVersion!: number;
  @IsUUID() sessionId!: string;
}
