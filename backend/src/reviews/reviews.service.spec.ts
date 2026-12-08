import { ReviewsService } from './reviews.service';
import { SchedulerService } from './scheduler.service';

describe('ReviewsService.submit', () => {
  it('rejects an answer when the card is not part of the submitted user session', async () => {
    const tx = {
      card: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'card-1', reviewVersion: 0 }),
      },
      studySessionItem: { findFirst: jest.fn().mockResolvedValue(null) },
      cardUpdate: jest.fn(),
    };
    const prisma = {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    };
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        timezone: 'UTC',
        dayStartHour: 4,
        newCardsPerDay: 10,
        reviewsPerDay: 100,
      }),
    };
    const service = new ReviewsService(
      prisma as never,
      new SchedulerService(),
      settings as never,
    );
    await expect(
      service.submit('user-1', 'card-1', {
        rating: 'good',
        expectedVersion: 0,
        sessionId: 'session-1',
      }),
    ).rejects.toMatchObject({ response: { code: 'STUDY_SESSION_MISMATCH' } });
  });

  it('returns refreshed hints after saving the new schedule', async () => {
    const tx = {
      card: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'card-1',
          repetitions: 2,
          intervalDays: 6,
          easeFactor: '2.5',
          dueAt: new Date('2026-11-01T12:00:00.000Z'),
          reviewVersion: 0,
          studyState: 'review',
          learningStep: 0,
          firstStudiedAt: null,
          previousIntervalDays: null,
          deckId: 'deck-1',
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      reviewLog: { create: jest.fn().mockResolvedValue({ id: 'review-1' }) },
      studySessionItem: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'item-1', processedAt: null }),
        update: jest.fn(),
      },
      studyDayUsage: {
        upsert: jest.fn().mockResolvedValue({ id: 'usage-1' }),
        update: jest.fn(),
      },
      studyDayCard: {
        findUnique: jest.fn().mockResolvedValue({ id: 'used-1' }),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
      },
      studySession: { update: jest.fn() },
      $queryRaw: jest.fn(),
    };
    const prisma = {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    };
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        sessionSize: 20,
        learningSteps: [1, 10],
        relearningSteps: [10],
        graduatingIntervalDays: 1,
        easyIntervalDays: 4,
        newOrder: 'added',
        newAfterReviewLimit: false,
        timezone: 'UTC',
        dayStartHour: 4,
      }),
    };
    const service = new ReviewsService(
      prisma as never,
      new SchedulerService(),
      settings as never,
    );
    const result = await service.submit(
      'user-1',
      'card-1',
      { rating: 'again', expectedVersion: 0, sessionId: 'session-1' },
      new Date('2026-11-01T12:00:00.000Z'),
    );
    expect(result.schedule.intervalDays).toBe(0);
    expect(result.reviewVersion).toBe(1);
    expect(result.reviewHints).toEqual({
      again: '<10 минут',
      hard: '<15 минут',
      good: '1 день',
      easy: '4 дня',
    });
  });

  it.each([
    { usedInDeck: 0, accepted: true },
    { usedInDeck: 10, accepted: false },
  ])(
    'enforces the new-card limit for the card’s deck with $usedInDeck used there',
    async ({ usedInDeck, accepted }) => {
      const now = new Date('2026-11-01T12:00:00.000Z');
      const tx = {
        card: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'card-2',
            deckId: 'deck-2',
            repetitions: 0,
            intervalDays: 0,
            easeFactor: '2.5',
            dueAt: now,
            reviewVersion: 0,
            studyState: 'new',
            learningStep: 0,
            firstStudiedAt: null,
            previousIntervalDays: null,
          }),
          count: jest.fn().mockResolvedValue(0),
          updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        },
        studySessionItem: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: 'item-2', processedAt: null }),
          update: jest.fn(),
        },
        studyDayUsage: { upsert: jest.fn(), update: jest.fn() },
        studyDayCard: {
          findUnique: jest.fn().mockResolvedValue(null),
          count: jest.fn(({ where }: { where: { deckId?: string } }) =>
            where.deckId ? usedInDeck : 10,
          ),
          create: jest.fn(),
        },
        reviewLog: { create: jest.fn().mockResolvedValue({ id: 'review-2' }) },
        studySession: { update: jest.fn() },
        $queryRaw: jest.fn(),
      };
      const prisma = {
        $transaction: (run: (client: typeof tx) => unknown) => run(tx),
      };
      const settings = {
        getEffectiveSettings: jest.fn().mockResolvedValue({
          newCardsPerDay: 10,
          reviewsPerDay: 100,
          learningSteps: [1, 10],
          relearningSteps: [10],
          graduatingIntervalDays: 1,
          easyIntervalDays: 4,
          newAfterReviewLimit: false,
          timezone: 'UTC',
          dayStartHour: 4,
        }),
      };
      const service = new ReviewsService(
        prisma as never,
        new SchedulerService(),
        settings as never,
      );
      const submitted = service.submit(
        'user-1',
        'card-2',
        { rating: 'good', expectedVersion: 0, sessionId: 'session-1' },
        now,
      );
      if (accepted) {
        await expect(submitted).resolves.toMatchObject({ reviewVersion: 1 });
        expect(tx.studyDayCard.create).toHaveBeenCalledTimes(1);
      } else {
        await expect(submitted).rejects.toMatchObject({
          response: { code: 'DAILY_LIMIT_REACHED' },
        });
        expect(tx.studyDayCard.create).not.toHaveBeenCalled();
      }
    },
  );

  it('rejects an early learning repeat even after every session card was shown', async () => {
    const now = new Date('2026-11-01T12:00:00.000Z');
    const tx = {
      card: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'card-1',
          deckId: 'deck-1',
          repetitions: 0,
          intervalDays: 0,
          easeFactor: '2.5',
          dueAt: new Date('2026-11-01T12:10:00.000Z'),
          reviewVersion: 1,
          studyState: 'learning',
          learningStep: 1,
          firstStudiedAt: now,
          previousIntervalDays: null,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      studySessionItem: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'item-1', processedAt: now }),
        count: jest.fn().mockResolvedValue(0),
        update: jest.fn(),
      },
      studyDayUsage: { upsert: jest.fn(), update: jest.fn() },
      studyDayCard: {
        findUnique: jest.fn().mockResolvedValue({ id: 'used-1' }),
      },
      reviewLog: { create: jest.fn().mockResolvedValue({ id: 'review-2' }) },
      studySession: { update: jest.fn() },
      $queryRaw: jest.fn(),
    };
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        sessionSize: 20,
        learningSteps: [1, 10],
        relearningSteps: [10],
        graduatingIntervalDays: 1,
        easyIntervalDays: 4,
        newOrder: 'added',
        newAfterReviewLimit: false,
        timezone: 'UTC',
        dayStartHour: 4,
      }),
    };
    const prisma = {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    };
    const service = new ReviewsService(
      prisma as never,
      new SchedulerService(),
      settings as never,
    );

    await expect(
      service.submit(
        'user-1',
        'card-1',
        { rating: 'good', expectedVersion: 1, sessionId: 'session-1' },
        now,
      ),
    ).rejects.toMatchObject({ response: { code: 'CARD_NOT_DUE' } });
    expect(tx.card.updateMany).not.toHaveBeenCalled();
    expect(tx.reviewLog.create).not.toHaveBeenCalled();
  });

  it('rejects an early learning repeat while session words remain untouched', async () => {
    const now = new Date('2026-11-01T12:00:00.000Z');
    const tx = {
      card: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'card-1',
          dueAt: new Date('2026-11-01T12:10:00.000Z'),
          reviewVersion: 1,
          studyState: 'learning',
        }),
      },
      studySessionItem: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ id: 'item-1', processedAt: now }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const prisma = {
      $transaction: (run: (client: typeof tx) => unknown) => run(tx),
    };
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        timezone: 'UTC',
        dayStartHour: 4,
      }),
    };
    const service = new ReviewsService(
      prisma as never,
      new SchedulerService(),
      settings as never,
    );

    await expect(
      service.submit(
        'user-1',
        'card-1',
        { rating: 'good', expectedVersion: 1, sessionId: 'session-1' },
        now,
      ),
    ).rejects.toMatchObject({ response: { code: 'CARD_NOT_DUE' } });
  });
});
