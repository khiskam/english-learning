import { Injectable } from '@nestjs/common';
import {
  DEFAULT_STUDY_SETTINGS,
  type EffectiveStudySettings,
  type StudyScheduleState,
  type StudyStateValue,
} from './study-schedule.types';
import { StudyDayService } from '../study/study-day.service';

export type RatingValue = 'again' | 'hard' | 'good' | 'easy';
export type ScheduleState = {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  dueAt: Date;
  studyState?: StudyStateValue;
  learningStep?: number;
  firstStudiedAt?: Date | null;
  previousIntervalDays?: number | null;
};
const DAY_MS = 24 * 60 * 60 * 1000;
const dayFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'unit',
  unit: 'day',
  unitDisplay: 'long',
});
const minuteFormatter = new Intl.NumberFormat('ru-RU', {
  style: 'unit',
  unit: 'minute',
  unitDisplay: 'long',
});

@Injectable()
export class SchedulerService {
  private readonly studyDay = new StudyDayService();
  getReviewHints(
    state: ScheduleState,
    now = new Date(),
    settings?: EffectiveStudySettings,
  ): Record<RatingValue, string> {
    const hints = {} as Record<RatingValue, string>;
    for (const rating of ['again', 'hard', 'good', 'easy'] as const) {
      const next = this.calculate(state, rating, now, settings);
      hints[rating] =
        next.intervalDays > 0
          ? dayFormatter.format(next.intervalDays)
          : `<${minuteFormatter.format(Math.max(1, Math.ceil((next.dueAt.getTime() - now.getTime()) / 60_000)))}`;
    }
    return hints;
  }

  calculate(
    state: ScheduleState,
    rating: RatingValue,
    now: Date,
    settings?: EffectiveStudySettings,
  ): ScheduleState {
    if (!state.studyState) return this.calculateReview(state, rating, now);
    const effective = settings ?? DEFAULT_STUDY_SETTINGS;
    if (state.studyState === 'review') {
      if (rating === 'again') {
        return {
          ...state,
          repetitions: 0,
          intervalDays: 0,
          easeFactor: this.roundEase(Math.max(1.3, state.easeFactor - 0.2)),
          studyState: 'relearning',
          learningStep: 0,
          previousIntervalDays:
            state.intervalDays || state.previousIntervalDays || null,
          firstStudiedAt: state.firstStudiedAt ?? now,
          dueAt: this.afterMinutes(now, effective.relearningSteps[0]),
        };
      }
      return {
        ...this.calculateReview(state, rating, now),
        studyState: 'review',
        learningStep: 0,
        firstStudiedAt: state.firstStudiedAt ?? now,
        previousIntervalDays: null,
      };
    }
    return this.calculateLearning(
      state as StudyScheduleState,
      rating,
      now,
      effective,
    );
  }

  private calculateLearning(
    state: StudyScheduleState,
    rating: RatingValue,
    now: Date,
    settings: EffectiveStudySettings,
  ): StudyScheduleState {
    const isRelearning = state.studyState === 'relearning';
    const steps = isRelearning
      ? settings.relearningSteps
      : settings.learningSteps;
    const normalizedSteps = steps.length ? steps : [1];
    const step = Math.min(
      Math.max(0, state.learningStep),
      normalizedSteps.length - 1,
    );
    const common = {
      ...state,
      firstStudiedAt: state.firstStudiedAt ?? now,
      previousIntervalDays: isRelearning ? state.previousIntervalDays : null,
    };
    const learningState: StudyStateValue = isRelearning
      ? 'relearning'
      : 'learning';

    if (rating === 'again') {
      return {
        ...common,
        repetitions: isRelearning ? 0 : state.repetitions,
        intervalDays: 0,
        studyState: learningState,
        learningStep: 0,
        dueAt: this.afterMinutes(now, normalizedSteps[0]),
      };
    }
    if (rating === 'easy') {
      return this.graduate(
        common,
        now,
        settings.easyIntervalDays,
        true,
        settings,
      );
    }
    if (rating === 'hard') {
      const minutes =
        normalizedSteps.length > 1
          ? Math.ceil(
              (normalizedSteps[step] +
                normalizedSteps[
                  Math.min(step + 1, normalizedSteps.length - 1)
                ]) /
                2,
            )
          : Math.ceil(normalizedSteps[step] * 1.5);
      return {
        ...common,
        intervalDays: 0,
        studyState: learningState,
        learningStep: step,
        dueAt: this.afterMinutes(now, minutes),
      };
    }
    if (step < normalizedSteps.length - 1) {
      return {
        ...common,
        intervalDays: 0,
        studyState: learningState,
        learningStep: step + 1,
        dueAt: this.afterMinutes(now, normalizedSteps[step + 1]),
      };
    }
    return this.graduate(
      common,
      now,
      settings.graduatingIntervalDays,
      false,
      settings,
    );
  }

  private graduate(
    state: StudyScheduleState,
    now: Date,
    intervalDays: number,
    easy: boolean,
    settings: EffectiveStudySettings,
  ): StudyScheduleState {
    return {
      ...state,
      repetitions: state.repetitions + 1,
      intervalDays,
      easeFactor: easy
        ? this.roundEase(state.easeFactor + 0.15)
        : state.easeFactor,
      studyState: 'review',
      learningStep: 0,
      previousIntervalDays: null,
      dueAt: this.studyDay.scheduleReviewDate(now, intervalDays, settings),
    };
  }

  private calculateReview(
    state: ScheduleState,
    rating: RatingValue,
    now: Date,
  ): ScheduleState {
    if (rating === 'again') {
      return {
        ...state,
        repetitions: 0,
        intervalDays: 0,
        easeFactor: this.roundEase(Math.max(1.3, state.easeFactor - 0.2)),
        dueAt: this.afterMinutes(now, 10),
      };
    }
    let intervalDays: number;
    let easeFactor = state.easeFactor;
    if (rating === 'hard') {
      intervalDays =
        state.repetitions === 0
          ? 1
          : Math.max(1, Math.round(state.intervalDays * 1.2));
      easeFactor = Math.max(1.3, state.easeFactor - 0.15);
    } else if (rating === 'good') {
      intervalDays =
        state.repetitions === 0
          ? 1
          : state.repetitions === 1
            ? 6
            : Math.max(1, Math.round(state.intervalDays * state.easeFactor));
    } else {
      intervalDays =
        state.repetitions === 0
          ? 4
          : state.repetitions === 1
            ? 8
            : Math.max(
                1,
                Math.round(
                  state.intervalDays * (state.easeFactor + 0.15) * 1.3,
                ),
              );
      easeFactor += 0.15;
    }
    return {
      ...state,
      repetitions: state.repetitions + 1,
      intervalDays,
      easeFactor: this.roundEase(easeFactor),
      dueAt: new Date(now.getTime() + intervalDays * DAY_MS),
    };
  }

  private afterMinutes(now: Date, minutes: number): Date {
    return new Date(now.getTime() + Math.max(1, minutes) * 60_000);
  }

  private roundEase(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
