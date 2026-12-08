import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../src/generated/prisma/client';
import { PrismaService } from '../src/prisma/prisma.service';
import { ReviewsService } from '../src/reviews/reviews.service';
import { SchedulerService } from '../src/reviews/scheduler.service';
import { StudyDayService } from '../src/study/study-day.service';
import { StudyQueueService } from '../src/study/study-queue.service';
import { StudySessionService } from '../src/study/study-session.service';
import { StudySettingsService } from '../src/study/study-settings.service';

describe('PostgreSQL constraints and cascades (e2e)', () => {
  const suffix = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const email = `database-${suffix}@example.test`;
  const contentHash = `${suffix.replaceAll('-', '').padEnd(64, '0').slice(0, 64)}`;
  const sharedHash = `c${contentHash.slice(1)}`;
  const migrationHash = `m${contentHash.slice(1)}`;
  const prisma = new PrismaService({
    getOrThrow: (key: string) => {
      if (key !== 'DATABASE_URL' || !process.env.DATABASE_URL)
        throw new Error('DATABASE_URL is required for database e2e tests');
      return process.env.DATABASE_URL;
    },
  } as never);

  beforeAll(async () => prisma.$connect());
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { contains: suffix } } });
    await prisma.audioAsset.deleteMany({
      where: { contentHash: { in: [contentHash, sharedHash, migrationHash] } },
    });
    await prisma.$disconnect();
  });

  it('enforces unique normalized email and audio content hash', async () => {
    await prisma.user.create({
      data: { displayName: 'First', email, passwordHash: 'argon2-hash' },
    });
    await expect(
      prisma.user.create({
        data: {
          displayName: 'Duplicate',
          email: email.toLowerCase(),
          passwordHash: 'argon2-hash',
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });

    await prisma.audioAsset.create({
      data: { contentHash, storageKey: `${contentHash}.mp3`, byteSize: 12 },
    });
    await expect(
      prisma.audioAsset.create({
        data: {
          contentHash,
          storageKey: `other-${contentHash}.mp3`,
          byteSize: 12,
        },
      }),
    ).rejects.toMatchObject({ code: 'P2002' });
  });

  it('cascades deck deletion to cards and reviews without deleting a shared audio asset', async () => {
    const first = await prisma.user.create({
      data: {
        displayName: 'First',
        email: `first-${suffix}@example.test`,
        passwordHash: 'hash',
      },
    });
    const second = await prisma.user.create({
      data: {
        displayName: 'Second',
        email: `second-${suffix}@example.test`,
        passwordHash: 'hash',
      },
    });
    const firstDeck = await prisma.deck.create({
      data: { userId: first.id, name: 'First deck' },
    });
    const secondDeck = await prisma.deck.create({
      data: { userId: second.id, name: 'Second deck' },
    });
    const asset = await prisma.audioAsset.create({
      data: {
        contentHash: sharedHash,
        storageKey: `${sharedHash}.mp3`,
        byteSize: 12,
      },
    });
    const firstCard = await prisma.card.create({
      data: {
        deckId: firstDeck.id,
        word: 'journey',
        translation: 'путешествие',
        exampleEn: 'The journey is long.',
        audioAssetId: asset.id,
      },
    });
    await prisma.card.create({
      data: {
        deckId: secondDeck.id,
        word: 'travel',
        translation: 'путешествовать',
        exampleEn: 'We travel often.',
        audioAssetId: asset.id,
      },
    });
    await prisma.reviewLog.create({
      data: {
        cardId: firstCard.id,
        rating: 'good',
        intervalDays: 1,
        easeFactor: 2.5,
        reviewVersion: 1,
      },
    });

    await prisma.deck.delete({ where: { id: firstDeck.id } });

    expect(
      await prisma.card.findUnique({ where: { id: firstCard.id } }),
    ).toBeNull();
    expect(
      await prisma.reviewLog.count({ where: { cardId: firstCard.id } }),
    ).toBe(0);
    expect(
      await prisma.audioAsset.findUnique({ where: { id: asset.id } }),
    ).not.toBeNull();
    expect(await prisma.card.count({ where: { deckId: secondDeck.id } })).toBe(
      1,
    );
  });

  it('stores study states while preserving schedules, history, and audio links', async () => {
    const user = await prisma.user.create({
      data: {
        displayName: 'Migration fixture',
        email: `migration-${suffix}@example.test`,
        passwordHash: 'hash',
      },
    });
    const deck = await prisma.deck.create({
      data: { userId: user.id, name: 'Migration fixture' },
    });
    const audio = await prisma.audioAsset.create({
      data: {
        contentHash: migrationHash,
        storageKey: `${migrationHash}.mp3`,
        byteSize: 12,
      },
    });
    const dueAt = new Date('2025-07-08T09:10:11.000Z');
    const [fresh, successful, lapsed] = await Promise.all([
      prisma.card.create({
        data: {
          deckId: deck.id,
          word: 'fresh',
          translation: 'новый',
          exampleEn: 'A fresh card.',
          dueAt,
          audioAssetId: audio.id,
        },
      }),
      prisma.card.create({
        data: {
          deckId: deck.id,
          word: 'successful',
          translation: 'успех',
          exampleEn: 'A successful card.',
          dueAt,
          repetitions: 3,
          intervalDays: 8,
          reviewVersion: 1,
          studyState: 'review',
          firstStudiedAt: new Date('2025-07-01T09:10:11Z'),
        },
      }),
      prisma.card.create({
        data: {
          deckId: deck.id,
          word: 'lapsed',
          translation: 'ошибка',
          exampleEn: 'A lapsed card.',
          dueAt,
          repetitions: 0,
          intervalDays: 0,
          reviewVersion: 2,
          studyState: 'relearning',
          firstStudiedAt: new Date('2025-07-01T09:10:11Z'),
          previousIntervalDays: 8,
        },
      }),
    ]);
    await prisma.reviewLog.create({
      data: {
        cardId: successful.id,
        rating: 'good',
        reviewedAt: new Date('2025-07-01T09:10:11Z'),
        intervalDays: 8,
        easeFactor: 2.5,
        reviewVersion: 1,
      },
    });
    await prisma.reviewLog.createMany({
      data: [
        {
          cardId: lapsed.id,
          rating: 'good',
          reviewedAt: new Date('2025-07-01T09:10:11Z'),
          intervalDays: 8,
          easeFactor: 2.5,
          reviewVersion: 1,
        },
        {
          cardId: lapsed.id,
          rating: 'again',
          reviewedAt: new Date('2025-07-02T09:10:11Z'),
          intervalDays: 0,
          easeFactor: 2.3,
          reviewVersion: 2,
        },
      ],
    });

    const migrated = await prisma.card.findMany({
      where: { id: { in: [fresh.id, successful.id, lapsed.id] } },
      orderBy: { word: 'asc' },
      select: {
        id: true,
        studyState: true,
        dueAt: true,
        reviewVersion: true,
        repetitions: true,
        intervalDays: true,
        firstStudiedAt: true,
        previousIntervalDays: true,
        audioAssetId: true,
        reviews: {
          orderBy: { reviewVersion: 'asc' },
          select: { rating: true },
        },
      },
    });
    expect(migrated.map(({ studyState }) => studyState)).toEqual([
      'new',
      'relearning',
      'review',
    ]);
    const migratedLapsed = migrated.find((card) => card.id === lapsed.id)!;
    expect(migratedLapsed).toMatchObject({
      dueAt,
      reviewVersion: 2,
      repetitions: 0,
      intervalDays: 0,
      firstStudiedAt: new Date('2025-07-01T09:10:11Z'),
      previousIntervalDays: 8,
      audioAssetId: null,
      reviews: [{ rating: 'good' }, { rating: 'again' }],
    });
    expect(migrated.find((card) => card.id === fresh.id)?.audioAssetId).toBe(
      audio.id,
    );
  });

  it('serializes two different new-card answers against the last daily slot', async () => {
    const user = await prisma.user.create({
      data: {
        displayName: 'Quota fixture',
        email: `quota-${suffix}@example.test`,
        passwordHash: 'hash',
      },
    });
    const deck = await prisma.deck.create({
      data: { userId: user.id, name: 'Quota fixture' },
    });
    await prisma.studySettings.create({
      data: { userId: user.id, newCardsPerDay: 1, reviewsPerDay: 100 },
    });
    const now = new Date();
    const cards = await Promise.all(
      ['quota-one', 'quota-two'].map((word) =>
        prisma.card.create({
          data: {
            deckId: deck.id,
            word,
            translation: 'лимит',
            exampleEn: 'Quota test.',
            dueAt: new Date(now.getTime() - 1000),
          },
        }),
      ),
    );
    const days = new StudyDayService();
    const settings = await new StudySettingsService(
      prisma,
      days,
    ).getEffectiveSettings(user.id, undefined, now);
    const day = days.getStudyDay(user.id, now, settings);
    const session = await prisma.studySession.create({
      data: {
        userId: user.id,
        deckId: deck.id,
        dayKey: day.key,
        targetCount: 2,
        items: {
          create: cards.map((card, position) => ({
            cardId: card.id,
            position,
          })),
        },
      },
    });
    const reviews = new ReviewsService(
      prisma,
      new SchedulerService(),
      new StudySettingsService(prisma, days),
      days,
    );

    const results = await Promise.allSettled(
      cards.map((card) =>
        reviews.submit(
          user.id,
          card.id,
          {
            rating: 'good',
            expectedVersion: 0,
            sessionId: session.id,
          },
          now,
        ),
      ),
    );
    expect(
      results.filter((result) => result.status === 'fulfilled'),
    ).toHaveLength(1);
    expect(
      results.filter((result) => result.status === 'rejected'),
    ).toHaveLength(1);
    expect(
      await prisma.studyDayCard.count({
        where: { userId: user.id, dayKey: day.key, quotaKind: 'new' },
      }),
    ).toBe(1);
    expect(
      await prisma.reviewLog.count({
        where: { card: { deck: { userId: user.id } } },
      }),
    ).toBe(1);
    expect(
      await prisma.studySession.findUnique({ where: { id: session.id } }),
    ).toMatchObject({ answerCount: 1 });
  });

  it.each(['added', 'random'] as const)(
    'includes all due reviews and daily new cards in one resumable session (%s order)',
    async (newOrder) => {
      const user = await prisma.user.create({
        data: {
          displayName: 'Queue fixture',
          email: `queue-${newOrder}-${suffix}@example.test`,
          passwordHash: 'hash',
        },
      });
      const deck = await prisma.deck.create({
        data: { userId: user.id, name: 'Queue fixture' },
      });
      await prisma.studySettings.create({
        data: {
          userId: user.id,
          newCardsPerDay: 10,
          reviewsPerDay: 100,
          sessionSize: 20,
          newOrder,
        },
      });
      await prisma.card.createMany({
        data: Array.from({ length: 888 }, (_, index) => ({
          deckId: deck.id,
          word: `queue-${index}`,
          translation: 'очередь',
          exampleEn: 'Queue fixture.',
        })),
      });
      const now = new Date();
      const days = new StudyDayService();
      const settings = new StudySettingsService(prisma, days);
      const queue = new StudyQueueService(prisma, settings, days);
      const sessions = new StudySessionService(
        prisma,
        queue,
        settings,
        days,
        new SchedulerService(),
      );

      const overview = await queue.getOverview(user.id, deck.id, now);
      expect(overview).toMatchObject({
        totalCards: 888,
        newBacklog: 888,
        newAvailableToday: 10,
        reviewAvailableToday: 0,
      });
      const first = await sessions.startOrResume(user.id, deck.id, now);
      expect(first.cards).toHaveLength(10);
      const resumed = await sessions.startOrResume(user.id, deck.id, now);
      expect(resumed.id).toBe(first.id);
      expect(
        await prisma.studyDayCard.count({ where: { userId: user.id } }),
      ).toBe(0);

      await sessions.finishSession(user.id, String(first.id), now);
      const firstEighty = await prisma.card.findMany({
        where: { deckId: deck.id },
        orderBy: { createdAt: 'asc' },
        take: 80,
        select: { id: true },
      });
      await prisma.card.updateMany({
        where: { id: { in: firstEighty.map(({ id }) => id) } },
        data: {
          studyState: 'review',
          repetitions: 2,
          intervalDays: 3,
          dueAt: new Date(now.getTime() - 60_000),
        },
      });
      const mixed = await sessions.startOrResume(user.id, deck.id, now);
      expect(mixed.cards).toHaveLength(90);
      const mixedCards = mixed.cards as Array<{ studyState: string }>;
      expect(
        mixedCards.filter((card) => card.studyState === 'review'),
      ).toHaveLength(80);
      expect(
        mixedCards.filter((card) => card.studyState === 'new'),
      ).toHaveLength(10);
      // A session created by the old version contained only the first 20 reviews.
      await prisma.studySessionItem.deleteMany({
        where: { sessionId: String(mixed.id), position: { gte: 20 } },
      });
      await prisma.studySession.update({
        where: { id: String(mixed.id) },
        data: { targetCount: 20 },
      });
      const reviewedCard = (
        mixed.cards as Array<{ id: string; reviewVersion: number }>
      )[0];
      await new ReviewsService(
        prisma,
        new SchedulerService(),
        settings,
        days,
      ).submit(
        user.id,
        reviewedCard.id,
        {
          rating: 'good',
          expectedVersion: reviewedCard.reviewVersion,
          sessionId: String(mixed.id),
        },
        now,
      );
      const expanded = await sessions.startOrResume(user.id, deck.id, now);
      expect(expanded.id).toBe(mixed.id);
      expect(expanded.targetCount).toBe(90);
      expect(expanded.cards).toHaveLength(90);
      expect(expanded.processedCount).toBe(1);
      expect(expanded.answerCount).toBe(1);
      const concurrentResumes = await Promise.all([
        sessions.startOrResume(user.id, deck.id, now),
        sessions.startOrResume(user.id, deck.id, now),
      ]);
      for (const expandedAgain of concurrentResumes) {
        expect(expandedAgain.targetCount).toBe(90);
        expect(expandedAgain.cards).toHaveLength(90);
      }
    },
  );

  it('expands concurrent resumes with only one database connection', async () => {
    const limited = new PrismaClient({
      adapter: new PrismaPg({
        connectionString: process.env.DATABASE_URL,
        max: 1,
      }),
      transactionOptions: { maxWait: 1000, timeout: 1000 },
    });
    try {
      const now = new Date();
      const user = await limited.user.create({
        data: {
          displayName: 'Single connection',
          email: `single-connection-${suffix}@example.test`,
          passwordHash: 'hash',
        },
      });
      const deck = await limited.deck.create({
        data: { userId: user.id, name: 'Single connection' },
      });
      await limited.card.createMany({
        data: Array.from({ length: 3 }, (_, index) => ({
          deckId: deck.id,
          word: `limited-${index}`,
          translation: 'слово',
          exampleEn: 'A word.',
        })),
      });
      const first = await limited.card.findFirstOrThrow({
        where: { deckId: deck.id },
      });
      const dayKey = new StudyDayService().getStudyDay(user.id, now, {
        timezone: 'UTC',
        dayStartHour: 4,
      }).key;
      const active = await limited.studySession.create({
        data: {
          userId: user.id,
          deckId: deck.id,
          dayKey,
          targetCount: 1,
          items: { create: { cardId: first.id, position: 0 } },
        },
      });
      const days = new StudyDayService();
      const settings = new StudySettingsService(limited as never, days);
      const queue = new StudyQueueService(limited as never, settings, days);
      const sessions = new StudySessionService(
        limited as never,
        queue,
        settings,
        days,
        new SchedulerService(),
      );
      const resumed = await Promise.all([
        sessions.startOrResume(user.id, deck.id, now),
        sessions.startOrResume(user.id, deck.id, now),
      ]);
      for (const session of resumed) {
        expect(session.id).toBe(active.id);
        expect(session.targetCount).toBe(3);
        expect(session.cards).toHaveLength(3);
      }
    } finally {
      await limited.$disconnect();
    }
  }, 15000);

  it('caps 150 overdue reviews at 100 while preserving the remaining due dates', async () => {
    const user = await prisma.user.create({
      data: {
        displayName: 'Review quota fixture',
        email: `review-quota-${suffix}@example.test`,
        passwordHash: 'hash',
      },
    });
    const deck = await prisma.deck.create({
      data: { userId: user.id, name: 'Review quota fixture' },
    });
    await prisma.studySettings.create({
      data: {
        userId: user.id,
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        sessionSize: 20,
        newAfterReviewLimit: false,
      },
    });
    const now = new Date();
    const dueAt = new Date(now.getTime() - 60_000);
    await prisma.card.createMany({
      data: Array.from({ length: 150 }, (_, index) => ({
        deckId: deck.id,
        word: `review-quota-${index}`,
        translation: 'повторение',
        exampleEn: 'Review quota fixture.',
        studyState: 'review' as const,
        repetitions: 2,
        intervalDays: 3,
        dueAt,
      })),
    });
    await prisma.card.createMany({
      data: Array.from({ length: 10 }, (_, index) => ({
        deckId: deck.id,
        word: `review-quota-new-${index}`,
        translation: 'новое',
        exampleEn: 'New card fixture.',
      })),
    });
    const days = new StudyDayService();
    const settings = new StudySettingsService(prisma, days);
    const queue = new StudyQueueService(prisma, settings, days);
    const sessions = new StudySessionService(
      prisma,
      queue,
      settings,
      days,
      new SchedulerService(),
    );
    const reviews = new ReviewsService(
      prisma,
      new SchedulerService(),
      settings,
      days,
    );
    const overdueBefore = await prisma.card.findMany({
      where: { deckId: deck.id, studyState: 'review' },
      select: { id: true, dueAt: true },
    });

    {
      const session = await sessions.startOrResume(user.id, deck.id, now);
      const cards = session.cards as Array<{
        id: string;
        reviewVersion: number;
        studyState: string;
      }>;
      expect(cards).toHaveLength(110);
      const dueReviews = cards.filter((card) => card.studyState === 'review');
      expect(dueReviews).toHaveLength(100);
      for (const card of dueReviews) {
        await reviews.submit(
          user.id,
          card.id,
          {
            rating: 'good',
            expectedVersion: card.reviewVersion,
            sessionId: String(session.id),
          },
          now,
        );
      }
      await sessions.finishSession(user.id, String(session.id), now);
    }

    const overview = await queue.getOverview(user.id, deck.id, now);
    expect(overview).toMatchObject({
      newAvailableToday: 0,
      reviewAvailableToday: 0,
      reviewsOverLimit: 50,
      blockedReason: 'daily_limit',
    });
    const next = await sessions.startOrResume(user.id, deck.id, now);
    expect(next.cards).toHaveLength(0);
    const overdueAfter = await prisma.card.findMany({
      where: {
        id: { in: overdueBefore.map(({ id }) => id) },
        studyState: 'review',
        dueAt: { lte: now },
      },
      select: { id: true, dueAt: true },
    });
    expect(overdueAfter).toHaveLength(50);
    expect(
      overdueAfter.every((card) => card.dueAt.getTime() === dueAt.getTime()),
    ).toBe(true);
  });
});
