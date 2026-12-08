import { StatisticsService } from './statistics.service';

describe('StatisticsService.getSummary', () => {
  const studySettings = {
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
    pendingTimezone: null,
    pendingDayStartHour: null,
    pendingEffectiveAt: null,
  };
  it('uses UTC day boundaries, owner-scoped counts, and a zero-safe success rate', async () => {
    const reviewCountArgs: Array<{
      where: {
        card: { deck: { userId: string } };
        reviewedAt: { gte: Date; lte: Date };
      };
    }> = [];
    const prisma = {
      studySettings: { upsert: jest.fn().mockResolvedValue(studySettings) },
      deck: { count: jest.fn().mockResolvedValue(2) },
      card: {
        count: jest.fn().mockResolvedValueOnce(9).mockResolvedValueOnce(3),
      },
      reviewLog: {
        count: jest.fn((args: (typeof reviewCountArgs)[number]) => {
          reviewCountArgs.push(args);
          return Promise.resolve(reviewCountArgs.length === 1 ? 4 : 11);
        }),
        groupBy: jest.fn().mockResolvedValue([
          { rating: 'good', _count: { rating: 2 } },
          { rating: 'hard', _count: { rating: 1 } },
          { rating: 'again', _count: { rating: 1 } },
        ]),
      },
    };
    const service = new StatisticsService(prisma as never);
    const summary = await service.getSummary(
      'user-1',
      new Date('2026-11-01T23:30:00.000Z'),
    );

    expect(summary).toEqual({
      deckCount: 2,
      cardCount: 9,
      newCardCount: 3,
      reviewsToday: 4,
      reviewsLast7Days: 11,
      successRatePercent: 75,
      timezone: 'UTC',
      newBacklog: 3,
      newAvailableToday: 0,
      reviewAvailableToday: 0,
      learningDueNow: 0,
      learningPending: 0,
      reviewsOverLimit: 0,
      studyDay: {
        startsAt: new Date('2026-11-01T04:00:00.000Z'),
        endsAt: new Date('2026-11-02T04:00:00.000Z'),
      },
    });
    expect(reviewCountArgs[0]?.where.card.deck.userId).toBe('user-1');
    expect(reviewCountArgs[0]?.where.reviewedAt.gte).toEqual(
      new Date('2026-11-01T04:00:00.000Z'),
    );
  });

  it('reports zero percent when there are no reviews', async () => {
    const prisma = {
      studySettings: { upsert: jest.fn().mockResolvedValue(studySettings) },
      deck: { count: jest.fn().mockResolvedValue(0) },
      card: { count: jest.fn().mockResolvedValue(0) },
      reviewLog: {
        count: jest.fn().mockResolvedValue(0),
        groupBy: jest.fn().mockResolvedValue([]),
      },
    };
    const summary = await new StatisticsService(prisma as never).getSummary(
      'user-1',
      new Date('2026-11-01T12:00:00Z'),
    );
    expect(summary.successRatePercent).toBe(0);
  });

  it('reports zero success when every answer was again', async () => {
    const prisma = {
      studySettings: { upsert: jest.fn().mockResolvedValue(studySettings) },
      deck: { count: jest.fn().mockResolvedValue(1) },
      card: { count: jest.fn().mockResolvedValue(1) },
      reviewLog: {
        count: jest.fn().mockResolvedValue(4),
        groupBy: jest
          .fn()
          .mockResolvedValue([{ rating: 'again', _count: { rating: 4 } }]),
      },
    };
    const summary = await new StatisticsService(prisma as never).getSummary(
      'user-1',
      new Date(),
    );
    expect(summary.successRatePercent).toBe(0);
  });
});
