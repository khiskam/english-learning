import { SchedulerService } from './scheduler.service';
import type { ScheduleState } from './scheduler.service';

describe('SchedulerService.calculate', () => {
  const service = new SchedulerService();
  const now = new Date('2026-11-01T12:00:00.000Z');
  const initial: ScheduleState = {
    repetitions: 0,
    intervalDays: 0,
    easeFactor: 2.5,
    dueAt: now,
  };
  const settings = {
    newCardsPerDay: 10,
    reviewsPerDay: 100,
    sessionSize: 20,
    learningSteps: [1, 10],
    relearningSteps: [10],
    graduatingIntervalDays: 1,
    easyIntervalDays: 4,
    timezone: 'UTC',
    dayStartHour: 4,
  };
  const state = (
    studyState: 'new' | 'learning' | 'review' | 'relearning',
    learningStep = 0,
  ) => ({
    ...initial,
    studyState,
    learningStep,
    firstStudiedAt: null,
    previousIntervalDays: null,
  });

  it.each([
    ['new', 'good', 'learning', 1, 10],
    ['learning', 'good', 'review', 0, 16 * 60],
    ['new', 'again', 'learning', 0, 1],
    ['new', 'hard', 'learning', 0, 6],
    ['new', 'easy', 'review', 0, 4 * 24 * 60 - 8 * 60],
    ['review', 'again', 'relearning', 0, 10],
    ['relearning', 'good', 'review', 0, 16 * 60],
  ] as const)(
    '%s + %s schedules %s in the expected interval',
    (studyState, rating, nextState, nextStep, minutes) => {
      const result = service.calculate(
        state(studyState, studyState === 'learning' ? 1 : 0),
        rating,
        now,
        settings,
      );
      expect(result.studyState).toBe(nextState);
      expect(result.learningStep).toBe(nextStep);
      expect(result.dueAt.getTime() - now.getTime()).toBe(minutes * 60_000);
    },
  );

  it('keeps review intervals and hints aligned with the calculated schedule', () => {
    const review = { ...state('review'), repetitions: 2, intervalDays: 6 };
    const hints = service.getReviewHints(review, now, settings);
    for (const rating of ['again', 'hard', 'good', 'easy'] as const) {
      const result = service.calculate(review, rating, now, settings);
      expect(hints[rating]).toContain(result.intervalDays > 0 ? 'д' : 'мин');
    }
  });

  it('labels a short learning step as an upper bound', () => {
    expect(service.getReviewHints(state('new'), now, settings).good).toBe(
      '<10 минут',
    );
  });

  it('normalizes the current learning step when the configured step count changes', () => {
    const result = service.calculate(state('learning', 8), 'good', now, {
      ...settings,
      learningSteps: [3],
    });
    expect(result.studyState).toBe('review');
    expect(result.dueAt.toISOString()).toBe('2026-11-02T04:00:00.000Z');
  });

  it('schedules learning graduation at the next local study-day boundary', () => {
    const evening = new Date('2026-03-28T18:00:00.000Z');
    const result = service.calculate(state('learning', 1), 'good', evening, {
      ...settings,
      timezone: 'Europe/Berlin',
      dayStartHour: 4,
    });
    expect(result.dueAt.toISOString()).toBe('2026-03-29T02:00:00.000Z');
  });

  it('starts good intervals at one, six, and fifteen days', () => {
    const first = service.calculate(initial, 'good', now);
    const second = service.calculate(first, 'good', now);
    const third = service.calculate(second, 'good', now);
    expect([
      first.intervalDays,
      second.intervalDays,
      third.intervalDays,
    ]).toEqual([1, 6, 15]);
  });

  it('uses four and eight days for the first two easy reviews', () => {
    const first = service.calculate(initial, 'easy', now);
    const second = service.calculate(first, 'easy', now);
    expect([first.intervalDays, second.intervalDays]).toEqual([4, 8]);
  });

  it('schedules hard and again reviews from the provided clock', () => {
    const hard = service.calculate(
      { ...initial, repetitions: 2, intervalDays: 6 },
      'hard',
      now,
    );
    const again = service.calculate(initial, 'again', now);
    expect(hard.intervalDays).toBe(7);
    expect(again.dueAt.getTime() - now.getTime()).toBe(600_000);
    expect(again.easeFactor).toBe(2.3);
  });

  it('clamps ease factor and intervals to their minimums', () => {
    const hard = service.calculate(
      { ...initial, repetitions: 3, intervalDays: 1, easeFactor: 1.3 },
      'hard',
      now,
    );
    expect(hard.easeFactor).toBe(1.3);
    expect(hard.intervalDays).toBe(1);
  });

  it('returns all four hints for new and previously reviewed cards', () => {
    expect(service.getReviewHints(initial, now)).toEqual({
      again: '<10 минут',
      hard: '1 день',
      good: '1 день',
      easy: '4 дня',
    });
    expect(
      service.getReviewHints(
        { ...initial, repetitions: 2, intervalDays: 6 },
        now,
      ),
    ).toEqual({
      again: '<10 минут',
      hard: '7 дней',
      good: '15 дней',
      easy: '21 день',
    });
  });

  it('refreshes hints from the state after an again review', () => {
    const reset = service.calculate(
      { ...initial, repetitions: 4, intervalDays: 30 },
      'again',
      now,
    );
    expect(service.getReviewHints(reset, now)).toEqual({
      again: '<10 минут',
      hard: '1 день',
      good: '1 день',
      easy: '4 дня',
    });
  });
});
