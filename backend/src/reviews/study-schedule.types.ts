import type { ScheduleState } from './scheduler.service';

export type StudyStateValue = 'new' | 'learning' | 'review' | 'relearning';

export type StudyScheduleState = ScheduleState & {
  studyState: StudyStateValue;
  learningStep: number;
  firstStudiedAt: Date | null;
  previousIntervalDays: number | null;
};

export type EffectiveStudySettings = {
  newCardsPerDay: number;
  reviewsPerDay: number;
  sessionSize: number;
  learningSteps: number[];
  relearningSteps: number[];
  graduatingIntervalDays: number;
  easyIntervalDays: number;
  timezone: string;
  dayStartHour: number;
  newOrder?: 'added' | 'random';
  newAfterReviewLimit?: boolean;
};

export const DEFAULT_STUDY_SETTINGS: EffectiveStudySettings = {
  newCardsPerDay: 10,
  reviewsPerDay: 100,
  sessionSize: 20,
  learningSteps: [1, 10],
  relearningSteps: [10],
  graduatingIntervalDays: 1,
  easyIntervalDays: 4,
  timezone: 'UTC',
  dayStartHour: 4,
  newOrder: 'added',
  newAfterReviewLimit: false,
};
