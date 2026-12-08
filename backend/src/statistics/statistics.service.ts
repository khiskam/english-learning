import { Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StudyDayService } from '../study/study-day.service';
import { StudySettingsService } from '../study/study-settings.service';
import { StudyQueueService } from '../study/study-queue.service';

export type StatisticsSummary = {
  deckCount: number;
  cardCount: number;
  newCardCount: number;
  reviewsToday: number;
  reviewsLast7Days: number;
  successRatePercent: number;
  timezone: string;
  studyDay: { startsAt: Date; endsAt: Date };
  newBacklog: number;
  newAvailableToday: number;
  reviewAvailableToday: number;
  learningDueNow: number;
  learningPending: number;
  reviewsOverLimit: number;
};
export type ActivityDay = {
  date: string;
  reviewCount: number;
  successfulReviewCount: number;
};
type ActivityRow = {
  date: string;
  reviewCount: bigint | number;
  successfulReviewCount: bigint | number;
};

@Injectable()
export class StatisticsService {
  private readonly days: StudyDayService;
  private readonly settings: StudySettingsService;
  private readonly queue?: StudyQueueService;

  constructor(
    prisma: PrismaService,
    days?: StudyDayService,
    settings?: StudySettingsService,
    queue?: StudyQueueService,
  ) {
    this.prisma = prisma;
    this.days = days ?? new StudyDayService();
    this.settings = settings ?? new StudySettingsService(prisma, this.days);
    this.queue = queue;
  }
  private readonly prisma: PrismaService;

  async getSummary(
    userId: string,
    now = new Date(),
  ): Promise<StatisticsSummary> {
    const studySettings = await this.settings.getEffectiveSettings(
      userId,
      undefined,
      now,
    );
    const today = this.days.getStudyDay(userId, now, studySettings);
    const studyOverview = await this.queue?.getOverview(userId, undefined, now);
    const startLast7 = this.days.shiftStudyDay(
      today.startsAt,
      -6,
      studySettings,
    ).startsAt;
    const startToday = today.startsAt;
    const cardScope: Prisma.CardWhereInput = { deck: { userId } };
    const reviewScope = { card: { deck: { userId } } };
    const [
      deckCount,
      cardCount,
      newCardCount,
      reviewsToday,
      reviewsLast7Days,
      distribution,
    ] = await Promise.all([
      this.prisma.deck.count({ where: { userId } }),
      this.prisma.card.count({ where: cardScope }),
      this.prisma.card.count({
        where: { ...cardScope, reviews: { none: {} } },
      }),
      this.prisma.reviewLog.count({
        where: { ...reviewScope, reviewedAt: { gte: startToday, lte: now } },
      }),
      this.prisma.reviewLog.count({
        where: { ...reviewScope, reviewedAt: { gte: startLast7, lte: now } },
      }),
      this.prisma.reviewLog.groupBy({
        by: ['rating'],
        where: reviewScope,
        _count: { rating: true },
      }),
    ]);
    const total = distribution.reduce((sum, row) => sum + row._count.rating, 0);
    const successful = distribution.reduce(
      (sum, row) =>
        sum +
        (['hard', 'good', 'easy'].includes(row.rating) ? row._count.rating : 0),
      0,
    );
    return {
      deckCount,
      cardCount,
      newCardCount,
      reviewsToday,
      reviewsLast7Days,
      successRatePercent: total
        ? Math.round((successful / total) * 1000) / 10
        : 0,
      timezone: studySettings.timezone,
      studyDay: { startsAt: today.startsAt, endsAt: today.endsAt },
      newBacklog: studyOverview?.newBacklog ?? newCardCount,
      newAvailableToday: studyOverview?.newAvailableToday ?? 0,
      reviewAvailableToday: studyOverview?.reviewAvailableToday ?? 0,
      learningDueNow: studyOverview?.learningDueNow ?? 0,
      learningPending: studyOverview?.learningPending ?? 0,
      reviewsOverLimit: studyOverview?.reviewsOverLimit ?? 0,
    };
  }

  async getActivity(
    userId: string,
    days = 30,
    now = new Date(),
  ): Promise<{
    items: ActivityDay[];
    timezone: string;
    dayStartHour: number;
    studyDay: { startsAt: Date; endsAt: Date };
  }> {
    const studySettings = await this.settings.getEffectiveSettings(
      userId,
      undefined,
      now,
    );
    const today = this.days.getStudyDay(userId, now, studySettings);
    const firstDay = this.days.shiftStudyDay(
      today.startsAt,
      -(days - 1),
      studySettings,
    );
    const start = firstDay.startsAt;
    const end = today.endsAt;
    const rows = await this.prisma.$queryRaw<ActivityRow[]>`
      SELECT to_char(((r."reviewedAt" AT TIME ZONE ${studySettings.timezone}) - make_interval(hours => ${studySettings.dayStartHour}))::date, 'YYYY-MM-DD') AS date,
        COUNT(*)::bigint AS "reviewCount",
        COUNT(*) FILTER (WHERE r.rating IN ('hard', 'good', 'easy'))::bigint AS "successfulReviewCount"
      FROM "review_logs" r
      INNER JOIN "cards" c ON c.id = r."cardId"
      INNER JOIN "decks" d ON d.id = c."deckId"
      WHERE d."userId" = CAST(${userId} AS UUID)
        AND r."reviewedAt" >= ${start}
        AND r."reviewedAt" < ${end}
      GROUP BY 1
      ORDER BY 1
    `;
    const grouped = new Map(rows.map((row) => [row.date, row]));
    const items = Array.from({ length: days }, (_, index) => {
      const date = this.days.shiftStudyDay(start, index, studySettings).key;
      const row = grouped.get(date);
      return {
        date,
        reviewCount: Number(row?.reviewCount ?? 0),
        successfulReviewCount: Number(row?.successfulReviewCount ?? 0),
      };
    });
    return {
      items,
      timezone: studySettings.timezone,
      dayStartHour: studySettings.dayStartHour,
      studyDay: { startsAt: today.startsAt, endsAt: today.endsAt },
    };
  }
}
