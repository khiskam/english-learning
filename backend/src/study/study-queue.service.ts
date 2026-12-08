import { Injectable } from '@nestjs/common';
import type { Card, Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import type { EffectiveStudySettings } from '../reviews/study-schedule.types';
import { StudyDayService } from './study-day.service';
import { StudySettingsService } from './study-settings.service';

type BootstrapRow = {
  cardId: string;
  deckId: string;
  quotaKind: 'new' | 'review';
};

@Injectable()
export class StudyQueueService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly settings: StudySettingsService,
    private readonly days: StudyDayService,
  ) {}

  async getOverview(userId: string, deckId?: string, now = new Date()) {
    const [effective, global] = await Promise.all([
      this.settings.getEffectiveSettings(userId, deckId, now),
      this.settings.getEffectiveSettings(userId, undefined, now),
    ]);
    const day = this.days.getStudyDay(userId, now, global);
    await this.ensureBootstrapped(userId, day, global);
    const cardScope: Prisma.CardWhereInput = {
      deck: { userId, ...(deckId ? { id: deckId } : {}) },
    };
    const dayScope = { userId, dayKey: day.key };
    const deckUsageScope = deckId ? { ...dayScope, deckId } : dayScope;
    const [
      totalCards,
      newBacklog,
      dueReviews,
      learningDueNow,
      learningPending,
      nextLearning,
      usedReview,
      usedDeckNew,
      usedDeckReview,
    ] = await Promise.all([
      this.prisma.card.count({ where: cardScope }),
      this.prisma.card.count({ where: { ...cardScope, studyState: 'new' } }),
      this.prisma.card.count({
        where: { ...cardScope, studyState: 'review', dueAt: { lte: now } },
      }),
      this.prisma.card.count({
        where: {
          ...cardScope,
          studyState: { in: ['learning', 'relearning'] },
          dueAt: { lte: now },
        },
      }),
      this.prisma.card.count({
        where: {
          ...cardScope,
          studyState: { in: ['learning', 'relearning'] },
          dueAt: { gt: now },
        },
      }),
      this.prisma.card.findFirst({
        where: {
          ...cardScope,
          studyState: { in: ['learning', 'relearning'] },
          dueAt: { gt: now },
        },
        select: { dueAt: true },
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.studyDayCard.count({
        where: { ...dayScope, quotaKind: 'review' },
      }),
      this.prisma.studyDayCard.count({
        where: { ...deckUsageScope, quotaKind: 'new' },
      }),
      this.prisma.studyDayCard.count({
        where: { ...deckUsageScope, quotaKind: 'review' },
      }),
    ]);
    const reviewLimit = Math.min(global.reviewsPerDay, effective.reviewsPerDay);
    const deckBudgets = deckId
      ? []
      : await this.getNewDeckBudgets(userId, day.key, now);
    const newRemaining = deckId
      ? Math.max(0, effective.newCardsPerDay - usedDeckNew)
      : deckBudgets.reduce((total, deck) => total + deck.remaining, 0);
    const reviewRemaining = Math.max(
      0,
      Math.min(global.reviewsPerDay - usedReview, reviewLimit - usedDeckReview),
    );
    const reviewAvailableToday = Math.min(dueReviews, reviewRemaining);
    const reviewBudgetBlocksNew =
      !effective.newAfterReviewLimit && dueReviews > 0 && reviewRemaining === 0;
    const newAvailableToday = deckId
      ? reviewBudgetBlocksNew
        ? 0
        : Math.min(newBacklog, newRemaining)
      : deckBudgets.reduce(
          (total, deck) =>
            total +
            (dueReviews > 0 &&
            reviewRemaining === 0 &&
            !deck.settings.newAfterReviewLimit
              ? 0
              : Math.min(deck.backlog, deck.remaining)),
          0,
        );
    const reviewsOverLimit = Math.max(0, dueReviews - reviewRemaining);
    let blockedReason: string | null = null;
    if (totalCards === 0) blockedReason = 'no_cards';
    else if (
      learningDueNow + reviewAvailableToday + newAvailableToday === 0 &&
      reviewsOverLimit > 0
    )
      blockedReason = 'daily_limit';
    else if (
      learningDueNow + reviewAvailableToday + newAvailableToday === 0 &&
      learningPending > 0
    )
      blockedReason = 'waiting_for_learning';
    else if (learningDueNow + reviewAvailableToday + newAvailableToday === 0)
      blockedReason = 'no_available_cards';
    return {
      totalCards,
      newBacklog,
      newAvailableToday,
      reviewAvailableToday,
      learningDueNow,
      learningPending,
      reviewsOverLimit,
      nextLearningAt: nextLearning?.dueAt ?? null,
      blockedReason,
      timezone: global.timezone,
      studyDay: day,
      newBudgetRemaining: newRemaining,
      reviewBudgetRemaining: reviewRemaining,
    };
  }

  private async getNewDeckBudgets(
    userId: string,
    dayKey: string,
    now: Date,
    deckId?: string,
  ) {
    const decks = deckId
      ? [{ id: deckId }]
      : await this.prisma.deck.findMany({
          where: { userId },
          select: { id: true },
        });
    return Promise.all(
      decks.map(async ({ id }) => {
        const [settings, backlog, used] = await Promise.all([
          this.settings.getEffectiveSettings(userId, id, now),
          this.prisma.card.count({
            where: { deck: { userId, id }, studyState: 'new' },
          }),
          this.prisma.studyDayCard.count({
            where: { userId, dayKey, deckId: id, quotaKind: 'new' },
          }),
        ]);
        return {
          id,
          settings,
          backlog,
          remaining: Math.max(0, settings.newCardsPerDay - used),
        };
      }),
    );
  }

  async selectCards(
    userId: string,
    deckId: string | undefined,
    now: Date,
    limit?: number,
    reservedCards: Pick<Card, 'id' | 'deckId' | 'studyState' | 'dueAt'>[] = [],
  ) {
    const overview = await this.getOverview(userId, deckId, now);
    limit ??=
      overview.learningDueNow +
      overview.reviewAvailableToday +
      overview.newAvailableToday;
    if (limit <= 0) return [];
    const scope: Prisma.CardWhereInput = {
      deck: { userId, ...(deckId ? { id: deckId } : {}) },
      ...(reservedCards.length
        ? { id: { notIn: reservedCards.map((card) => card.id) } }
        : {}),
    };
    const selected: Card[] = [];
    const usedCards = await this.prisma.studyDayCard.findMany({
      where: { userId, dayKey: overview.studyDay.key },
      select: { cardId: true },
      take: 20_000,
    });
    const usedIds = new Set(usedCards.map(({ cardId }) => cardId));
    const learningCandidates = await this.prisma.card.findMany({
      where: {
        ...scope,
        studyState: { in: ['learning', 'relearning'] },
        dueAt: { lte: now },
      },
      orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
      take: Math.min(20_000, limit + overview.reviewBudgetRemaining),
    });
    const reservedReviews = reservedCards.filter(
      (card) => card.studyState === 'review' && card.dueAt <= now,
    ).length;
    const reservedLearning = reservedCards.filter(
      (card) =>
        (card.studyState === 'learning' || card.studyState === 'relearning') &&
        card.dueAt <= now &&
        !usedIds.has(card.id),
    ).length;
    let carriedReviewBudget = Math.max(
      0,
      overview.reviewBudgetRemaining - reservedReviews - reservedLearning,
    );
    for (const card of learningCandidates) {
      if (usedIds.has(String(card.id))) selected.push(card);
      else if (carriedReviewBudget > 0) {
        selected.push(card);
        carriedReviewBudget -= 1;
      }
      if (selected.length >= limit) break;
    }
    const roomAfterLearning = Math.max(0, limit - selected.length);
    if (roomAfterLearning > 0 && overview.reviewAvailableToday > 0) {
      const reviewLimit = Math.min(
        roomAfterLearning,
        Math.max(0, overview.reviewAvailableToday - reservedReviews),
        carriedReviewBudget,
      );
      const reviews = await this.prisma.card.findMany({
        where: { ...scope, studyState: 'review', dueAt: { lte: now } },
        orderBy: [{ dueAt: 'asc' }, { id: 'asc' }],
        take: reviewLimit,
      });
      selected.push(...reviews);
    }
    const roomAfterReviews = Math.max(0, limit - selected.length);
    if (roomAfterReviews > 0 && overview.newAvailableToday > 0) {
      const globalSettings = await this.settings.getEffectiveSettings(
        userId,
        deckId,
        now,
      );
      const budgets = (
        await this.getNewDeckBudgets(userId, overview.studyDay.key, now, deckId)
      )
        .map((budget) => ({
          ...budget,
          remaining: Math.max(
            0,
            budget.remaining -
              reservedCards.filter(
                (card) =>
                  card.studyState === 'new' && card.deckId === budget.id,
              ).length,
          ),
        }))
        .filter(
          (budget) =>
            budget.remaining > 0 &&
            (overview.reviewBudgetRemaining > 0 ||
              overview.reviewsOverLimit === 0 ||
              budget.settings.newAfterReviewLimit),
        );
      let newCards: Card[];
      if (globalSettings.newOrder === 'random') {
        newCards = (
          await Promise.all(
            budgets.map(async (budget) => {
              const ids = await this.prisma.$queryRaw<Array<{ id: string }>>`
                SELECT c.id FROM "cards" c JOIN "decks" d ON d.id = c."deckId"
                WHERE d."userId" = CAST(${userId} AS UUID) AND d.id = CAST(${budget.id} AS UUID)
                  AND c."studyState" = 'new'::"StudyState"
                  AND NOT (c.id = ANY(${reservedCards.map((card) => card.id)}::uuid[]))
                ORDER BY random() LIMIT ${Math.min(roomAfterReviews, budget.remaining)}`;
              return this.prisma.card.findMany({
                where: {
                  deck: { userId, id: budget.id },
                  id: { in: ids.map(({ id }) => String(id)) },
                },
              });
            }),
          )
        ).flat();
        for (let index = newCards.length - 1; index > 0; index--) {
          const swapIndex = Math.floor(Math.random() * (index + 1));
          [newCards[index], newCards[swapIndex]] = [
            newCards[swapIndex],
            newCards[index],
          ];
        }
        newCards = newCards.slice(0, roomAfterReviews);
      } else {
        newCards = (
          await Promise.all(
            budgets.map((budget) =>
              this.prisma.card.findMany({
                where: {
                  deck: { userId, id: budget.id },
                  ...(reservedCards.length
                    ? { id: { notIn: reservedCards.map((card) => card.id) } }
                    : {}),
                  studyState: 'new',
                },
                orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
                take: Math.min(roomAfterReviews, budget.remaining),
              }),
            ),
          )
        )
          .flat()
          .sort(
            (a, b) =>
              a.createdAt.getTime() - b.createdAt.getTime() ||
              a.id.localeCompare(b.id),
          )
          .slice(0, roomAfterReviews);
      }
      selected.push(...newCards);
    }
    return selected;
  }

  private async ensureBootstrapped(
    userId: string,
    day: { key: string; startsAt: Date; endsAt: Date },
    settings: EffectiveStudySettings,
  ) {
    await this.prisma.$transaction(async (tx) => {
      await tx.studyDayUsage.upsert({
        where: {
          userId_dayKey_scopeKey: { userId, dayKey: day.key, scopeKey: 'all' },
        },
        create: {
          userId,
          dayKey: day.key,
          scopeKey: 'all',
          timezone: settings.timezone,
          startsAt: day.startsAt,
          endsAt: day.endsAt,
        },
        update: {},
      });
      await tx.$queryRaw`SELECT id FROM "study_day_usages"
        WHERE "userId" = CAST(${userId} AS UUID) AND "dayKey" = ${day.key} AND "scopeKey" = 'all' FOR UPDATE`;
      const usage = await tx.studyDayUsage.findUnique({
        where: {
          userId_dayKey_scopeKey: { userId, dayKey: day.key, scopeKey: 'all' },
        },
      });
      if (usage?.bootstrappedAt) return;
      const historical = await tx.$queryRaw<BootstrapRow[]>`
        SELECT DISTINCT ON (c.id) c.id AS "cardId", c."deckId" AS "deckId",
          CASE WHEN EXISTS (
            SELECT 1 FROM "review_logs" previous
            WHERE previous."cardId" = c.id AND previous."reviewedAt" < ${day.startsAt}
          ) THEN 'review' ELSE 'new' END AS "quotaKind"
        FROM "review_logs" r
        JOIN "cards" c ON c.id = r."cardId"
        JOIN "decks" d ON d.id = c."deckId"
        WHERE d."userId" = CAST(${userId} AS UUID)
          AND r."reviewedAt" >= ${day.startsAt} AND r."reviewedAt" < ${day.endsAt}
        ORDER BY c.id, r."reviewedAt", r.id`;
      if (historical.length) {
        await tx.studyDayCard.createMany({
          data: historical.map((row) => ({
            userId,
            dayKey: day.key,
            cardId: row.cardId,
            deckId: row.deckId,
            quotaKind: row.quotaKind,
          })),
          skipDuplicates: true,
        });
      }
      await tx.studyDayUsage.update({
        where: {
          userId_dayKey_scopeKey: { userId, dayKey: day.key, scopeKey: 'all' },
        },
        data: {
          bootstrappedAt: new Date(),
          timezone: settings.timezone,
          startsAt: day.startsAt,
          endsAt: day.endsAt,
        },
      });
    });
  }
}
