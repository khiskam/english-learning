import { StudyQueueService } from './study-queue.service';
import { StudyDayService } from './study-day.service';
import { StudySettingsService } from './study-settings.service';

describe('StudyQueueService.getOverview', () => {
  it('separates new backlog from today’s available cards and review budget', async () => {
    const transaction = jest.fn();
    const prisma = {
      studyDayUsage: {
        upsert: jest
          .fn()
          .mockResolvedValue({ id: 'usage-1', bootstrappedAt: new Date() }),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      studyDayCard: {
        count: jest.fn().mockResolvedValue(0),
        createMany: jest.fn(),
      },
      $transaction: transaction,
      $queryRaw: jest.fn().mockResolvedValue([]),
      studySettings: {
        upsert: jest.fn().mockResolvedValue({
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
        }),
      },
      deck: {
        findFirst: jest.fn().mockResolvedValue({ id: 'deck-1' }),
        findMany: jest.fn().mockResolvedValue([{ id: 'deck-1' }]),
      },
      deckStudySettings: { findUnique: jest.fn() },
      card: {
        count: jest.fn(({ where }: { where: Record<string, unknown> }) => {
          const state = where.studyState;
          return state === 'new' || !state ? 888 : 0;
        }),
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    transaction.mockImplementation((callback: (tx: unknown) => unknown) =>
      callback(prisma),
    );
    const settings = new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    );
    const queue = new StudyQueueService(
      prisma as never,
      settings,
      new StudyDayService(),
    );
    const overview = await queue.getOverview(
      'user-1',
      undefined,
      new Date('2026-11-01T12:00:00Z'),
    );
    expect(overview).toMatchObject({
      totalCards: 888,
      newBacklog: 888,
      newAvailableToday: 10,
      reviewAvailableToday: 0,
      learningDueNow: 0,
    });
  });

  it('keeps a new deck available after another deck used its daily new-card limit', async () => {
    const now = new Date('2026-11-01T12:00:00Z');
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        newAfterReviewLimit: false,
        timezone: 'UTC',
        dayStartHour: 4,
      }),
    };
    const prisma = {
      $transaction: (run: (tx: unknown) => unknown) => run(prisma),
      studyDayUsage: {
        upsert: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ bootstrappedAt: now }),
      },
      studyDayCard: {
        count: jest.fn(({ where }: { where: { deckId?: string } }) =>
          where.deckId === 'deck-2' ? 0 : 10,
        ),
      },
      card: {
        count: jest.fn(({ where }: { where: { studyState?: string } }) =>
          !where.studyState || where.studyState === 'new' ? 200 : 0,
        ),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $queryRaw: jest.fn(),
    };
    const queue = new StudyQueueService(
      prisma as never,
      settings as never,
      new StudyDayService(),
    );

    const overview = await queue.getOverview('user-1', 'deck-2', now);
    expect(overview.newBacklog).toBe(200);
    expect(overview.newAvailableToday).toBe(10);
  });

  it('adds remaining new-card capacity across decks in the all-deck overview', async () => {
    const now = new Date('2026-11-01T12:00:00Z');
    const settings = {
      getEffectiveSettings: jest.fn().mockResolvedValue({
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        newAfterReviewLimit: false,
        timezone: 'UTC',
        dayStartHour: 4,
      }),
    };
    const prisma = {
      $transaction: (run: (tx: unknown) => unknown) => run(prisma),
      studyDayUsage: {
        upsert: jest.fn(),
        findUnique: jest.fn().mockResolvedValue({ bootstrappedAt: now }),
      },
      studyDayCard: {
        count: jest.fn(
          ({ where }: { where: { deckId?: string; quotaKind: string } }) =>
            where.quotaKind === 'new' && !where.deckId
              ? 10
              : where.quotaKind === 'new' && where.deckId === 'deck-1'
                ? 10
                : 0,
        ),
      },
      deck: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ id: 'deck-1' }, { id: 'deck-2' }]),
      },
      card: {
        count: jest.fn(({ where }: { where: { studyState?: string } }) =>
          !where.studyState || where.studyState === 'new' ? 400 : 0,
        ),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $queryRaw: jest.fn(),
    };
    const queue = new StudyQueueService(
      prisma as never,
      settings as never,
      new StudyDayService(),
    );

    const overview = await queue.getOverview('user-1', undefined, now);
    expect(overview.newAvailableToday).toBe(10);
  });
});

describe('StudyQueueService.selectCards', () => {
  it.each(['added', 'random'] as const)(
    'draws new cards from a deck with capacity in %s order',
    async (newOrder) => {
      const now = new Date('2026-11-01T12:00:00Z');
      const settings = {
        getEffectiveSettings: jest.fn().mockResolvedValue({
          newCardsPerDay: 10,
          newOrder,
          newAfterReviewLimit: false,
        }),
      };
      const prisma = {
        deck: {
          findMany: jest
            .fn()
            .mockResolvedValue([{ id: 'deck-1' }, { id: 'deck-2' }]),
        },
        studyDayCard: {
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn(({ where }: { where: { deckId: string } }) =>
            where.deckId === 'deck-1' ? 10 : 0,
          ),
        },
        card: {
          count: jest.fn().mockResolvedValue(200),
          findMany: jest.fn(
            ({
              where,
            }: {
              where: {
                studyState?: string;
                deck?: { id: string };
                id?: { in: string[] };
              };
            }) => {
              if (where.id?.in)
                return where.id.in.map((id) => ({
                  id,
                  deckId: id.startsWith('deck-2') ? 'deck-2' : 'deck-1',
                  createdAt: now,
                }));
              if (where.studyState !== 'new') return [];
              const deckId = where.deck?.id ?? 'deck-1';
              return Array.from({ length: 10 }, (_, index) => ({
                id: `${deckId}-card-${index}`,
                deckId,
                createdAt: new Date(
                  `2026-11-01T10:${String(index).padStart(2, '0')}:00Z`,
                ),
              }));
            },
          ),
        },
        $queryRaw: jest.fn(
          (_strings: TemplateStringsArray, ...values: unknown[]) => {
            const deckId = values.includes('deck-2') ? 'deck-2' : 'deck-1';
            return Array.from({ length: 10 }, (_, index) => ({
              id: `${deckId}-card-${index}`,
            }));
          },
        ),
      };
      const queue = new StudyQueueService(
        prisma as never,
        settings as never,
        new StudyDayService(),
      );
      jest.spyOn(queue, 'getOverview').mockResolvedValue({
        newAvailableToday: 10,
        reviewAvailableToday: 0,
        reviewBudgetRemaining: 100,
        reviewsOverLimit: 0,
        studyDay: { key: '2026-11-01' },
      } as never);

      const cards = await queue.selectCards('user-1', undefined, now, 20);
      expect(cards).toHaveLength(10);
      expect(cards.every((card) => card.deckId === 'deck-2')).toBe(true);
    },
  );
});
