import { IsOptional, IsUUID } from 'class-validator';

export class StartStudySessionDto {
  @IsOptional() @IsUUID() deckId?: string;
}

export class StudyOverviewQueryDto {
  @IsOptional() @IsUUID() deckId?: string;
}
