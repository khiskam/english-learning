import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StudyDayService } from '../study/study-day.service';
import { StudySettingsService } from '../study/study-settings.service';
import { StudyQueueService } from '../study/study-queue.service';
import { StudySessionService } from '../study/study-session.service';
import { ReviewHistoryDto } from './dto/review-history.dto';
import { SubmitReviewDto } from './dto/submit-review.dto';
import { SchedulerService } from './scheduler.service';

@Injectable()
export class ReviewsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
    private readonly settings: StudySettingsService,
    @Inject(StudyDayService) private readonly days = new StudyDayService(),
    private readonly queue?: StudyQueueService,
    private readonly sessions?: StudySessionService,
  ) {}

  async submit(
    userId: string,
    cardId: string,
    input: SubmitReviewDto,
    now = new Date(),
  ) {
    const globalSettings = await this.settings.getEffectiveSettings(
      userId,
      undefined,
      now,
    );
    const day = this.days.getStudyDay(userId, now, globalSettings);
    const result = await this.prisma.$transaction(async (tx) => {
      const card = await tx.card.findFirst({
        where: { id: cardId, deck: { userId } },
        select: {
          id: true,
          deckId: true,
          repetitions: true,
          intervalDays: true,
          easeFactor: true,
          dueAt: true,
          reviewVersion: true,
          studyState: true,
          learningStep: true,
          firstStudiedAt: true,
          previousIntervalDays: true,
        },
      });
      if (!card)
        throw new NotFoundException({
          code: 'CARD_NOT_FOUND',
          message: 'Карточка не найдена',
        });
      const sessionItem = await tx.studySessionItem.findFirst({
        where: {
          cardId,
          session: {
            id: input.sessionId,
            userId,
            finishedAt: null,
            dayKey: day.key,
          },
        },
        select: { id: true, processedAt: true },
      });
      if (!sessionItem)
        throw new ConflictException({
          code: 'STUDY_SESSION_MISMATCH',
          message: 'Карточка не относится к текущему занятию',
        });
      if (card.reviewVersion !== input.expectedVersion)
        throw new ConflictException({
          code: 'REVIEW_VERSION_CONFLICT',
          message:
            'Состояние карточки изменилось; обновите её перед повторной оценкой',
        });
      if (card.studyState !== 'new' && card.dueAt > now) {
        throw new ConflictException({
          code: 'CARD_NOT_DUE',
          message: 'Эта карточка пока не готова к повторению',
        });
      }
      const cardSettings = await this.settings.getEffectiveSettings(
        userId,
        card.deckId,
        now,
      );
      await tx.studyDayUsage.upsert({
        where: {
          userId_dayKey_scopeKey: { userId, dayKey: day.key, scopeKey: 'all' },
        },
        create: {
          userId,
          dayKey: day.key,
          scopeKey: 'all',
          timezone: globalSettings.timezone,
          startsAt: day.startsAt,
          endsAt: day.endsAt,
        },
        update: {},
      });
      await tx.$queryRaw`SELECT id FROM "study_day_usages"
        WHERE "userId" = CAST(${userId} AS UUID) AND "dayKey" = ${day.key}
          AND "scopeKey" = 'all' FOR UPDATE`;

      const used = await tx.studyDayCard.findUnique({
        where: { userId_dayKey_cardId: { userId, dayKey: day.key, cardId } },
        select: { id: true },
      });
      const quotaKind = card.studyState === 'new' ? 'new' : 'review';
      if (!used) {
        const [globalUsed, deckUsed] = await Promise.all([
          tx.studyDayCard.count({
            where: { userId, dayKey: day.key, quotaKind },
          }),
          tx.studyDayCard.count({
            where: { userId, dayKey: day.key, deckId: card.deckId, quotaKind },
          }),
        ]);
        const globalLimit =
          quotaKind === 'new'
            ? globalSettings.newCardsPerDay
            : globalSettings.reviewsPerDay;
        const deckLimit =
          quotaKind === 'new'
            ? cardSettings.newCardsPerDay
            : cardSettings.reviewsPerDay;
        if (
          deckUsed >= deckLimit ||
          (quotaKind === 'review' && globalUsed >= globalLimit)
        )
          throw new ConflictException({
            code: 'DAILY_LIMIT_REACHED',
            message: 'Дневной лимит уже исчерпан',
          });
        if (quotaKind === 'new' && !cardSettings.newAfterReviewLimit) {
          const [dueReviews, globalReviewsUsed, deckReviewsUsed] =
            await Promise.all([
              tx.card.count({
                where: {
                  deck: { userId },
                  studyState: 'review',
                  dueAt: { lte: now },
                },
              }),
              tx.studyDayCard.count({
                where: { userId, dayKey: day.key, quotaKind: 'review' },
              }),
              tx.studyDayCard.count({
                where: {
                  userId,
                  dayKey: day.key,
                  deckId: card.deckId,
                  quotaKind: 'review',
                },
              }),
            ]);
          if (
            dueReviews > 0 &&
            (globalReviewsUsed >= globalSettings.reviewsPerDay ||
              deckReviewsUsed >= cardSettings.reviewsPerDay)
          )
            throw new ConflictException({
              code: 'DAILY_LIMIT_REACHED',
              message:
                'Новые карточки откроются после выполнения лимита повторений',
            });
        }
        await tx.studyDayCard.create({
          data: {
            userId,
            dayKey: day.key,
            cardId,
            deckId: card.deckId,
            quotaKind,
          },
        });
        await tx.studyDayUsage.update({
          where: {
            userId_dayKey_scopeKey: {
              userId,
              dayKey: day.key,
              scopeKey: 'all',
            },
          },
          data:
            quotaKind === 'new'
              ? { newCount: { increment: 1 } }
              : { reviewCount: { increment: 1 } },
        });
      }

      const beforeState = card.studyState;
      const schedule = this.scheduler.calculate(
        {
          repetitions: card.repetitions,
          intervalDays: card.intervalDays,
          easeFactor: Number(card.easeFactor),
          dueAt: card.dueAt,
          studyState: card.studyState,
          learningStep: card.learningStep,
          firstStudiedAt: card.firstStudiedAt,
          previousIntervalDays: card.previousIntervalDays,
        },
        input.rating,
        now,
        cardSettings,
      );
      const nextVersion = card.reviewVersion + 1;
      const updated = await tx.card.updateMany({
        where: {
          id: cardId,
          reviewVersion: input.expectedVersion,
          deck: { userId },
        },
        data: {
          repetitions: schedule.repetitions,
          intervalDays: schedule.intervalDays,
          easeFactor: schedule.easeFactor,
          dueAt: schedule.dueAt,
          studyState: schedule.studyState,
          learningStep: schedule.learningStep,
          firstStudiedAt: schedule.firstStudiedAt,
          previousIntervalDays: schedule.previousIntervalDays,
          reviewVersion: { increment: 1 },
        },
      });
      if (updated.count !== 1)
        throw new ConflictException({
          code: 'REVIEW_VERSION_CONFLICT',
          message: 'Оценка уже принята или карточка изменилась',
        });
      const review = await tx.reviewLog.create({
        data: {
          cardId,
          rating: input.rating,
          reviewedAt: now,
          intervalDays: schedule.intervalDays,
          easeFactor: schedule.easeFactor,
          reviewVersion: nextVersion,
          beforeState,
          afterState: schedule.studyState,
        },
      });
      await tx.studySessionItem.update({
        where: { id: sessionItem.id },
        data: {
          processedAt: sessionItem.processedAt ?? now,
          answerCount: { increment: 1 },
        },
      });
      await tx.studySession.update({
        where: { id: input.sessionId },
        data: { answerCount: { increment: 1 } },
      });
      return {
        reviewId: review.id,
        schedule,
        reviewVersion: nextVersion,
        reviewHints: this.scheduler.getReviewHints(schedule, now, cardSettings),
        sessionId: input.sessionId,
      };
    });
    if (!this.queue || !this.sessions) return result;
    const session = await this.sessions.getSession(
      userId,
      input.sessionId,
      now,
    );
    return { ...result, session, overview: session.overview };
  }

  async history(userId: string, query: ReviewHistoryDto) {
    const where = { card: { deck: { userId } } };
    const [items, total] = await Promise.all([
      this.prisma.reviewLog.findMany({
        where,
        select: {
          id: true,
          rating: true,
          reviewedAt: true,
          intervalDays: true,
          easeFactor: true,
          reviewVersion: true,
          card: {
            select: {
              id: true,
              word: true,
              deck: { select: { id: true, name: true } },
            },
          },
        },
        orderBy: [{ reviewedAt: 'desc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.reviewLog.count({ where }),
    ]);
    return { items, page: query.page, pageSize: query.pageSize, total };
  }
}
