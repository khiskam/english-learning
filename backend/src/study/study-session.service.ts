import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StudyDayService } from './study-day.service';
import { StudyQueueService } from './study-queue.service';
import { StudySettingsService } from './study-settings.service';
import { SchedulerService } from '../reviews/scheduler.service';

@Injectable()
export class StudySessionService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: StudyQueueService,
    private readonly settings: StudySettingsService,
    private readonly days: StudyDayService,
    private readonly scheduler: SchedulerService,
  ) {}

  async startOrResume(userId: string, deckId?: string, now = new Date()) {
    const settings = await this.settings.getEffectiveSettings(
      userId,
      deckId,
      now,
    );
    const day = this.days.getStudyDay(userId, now, settings);
    const active = await this.prisma.studySession.findFirst({
      where: { userId, finishedAt: null },
      orderBy: { createdAt: 'desc' },
    });
    if (
      active &&
      active.dayKey === day.key &&
      active.deckId === (deckId ?? null)
    ) {
      await this.expandSession(userId, active.id, deckId, now);
      return this.getSession(userId, active.id, now);
    }
    if (active) await this.finishSession(userId, active.id, now);

    const cards = await this.queue.selectCards(userId, deckId, now);
    let record: { id: string };
    try {
      record = await this.prisma.studySession.create({
        data: {
          userId,
          deckId: deckId ?? null,
          dayKey: day.key,
          targetCount: cards.length,
          finishedAt: cards.length ? null : now,
          items: {
            create: cards.map((card, position) => ({
              cardId: String(card.id),
              position,
            })),
          },
        },
        select: { id: true },
      });
    } catch (error) {
      const competing = await this.prisma.studySession.findFirst({
        where: { userId, finishedAt: null },
        orderBy: { createdAt: 'desc' },
        select: { id: true },
      });
      if (!competing) throw error;
      return this.getSession(userId, competing.id, now);
    }
    return this.getSession(userId, record.id, now);
  }

  private async expandSession(
    userId: string,
    sessionId: string,
    deckId: string | undefined,
    now: Date,
  ) {
    for (;;) {
      const session = await this.prisma.studySession.findFirst({
        where: { id: sessionId, userId, finishedAt: null },
        include: { items: true },
      });
      if (!session) return;
      const reservedCards = await this.prisma.card.findMany({
        where: {
          id: { in: session.items.map((item) => item.cardId) },
          deck: { userId },
        },
        select: { id: true, deckId: true, studyState: true, dueAt: true },
      });
      // Queue reads may use their own transactions; finish them before taking a connection for writes.
      const cards = await this.queue.selectCards(
        userId,
        deckId,
        now,
        undefined,
        reservedCards,
      );
      if (!cards.length) return;
      const appended = await this.prisma.$transaction(async (tx) => {
        await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext(${sessionId}))::text`;
        const latest = await tx.studySession.findFirst({
          where: { id: sessionId, userId, finishedAt: null },
          include: { items: true },
        });
        if (!latest) return true;
        const originalIds = new Set(session.items.map((item) => item.cardId));
        if (
          latest.items.length !== originalIds.size ||
          latest.items.some((item) => !originalIds.has(item.cardId))
        )
          return false;
        const nextPosition = latest.items.reduce(
          (position, item) => Math.max(position, item.position + 1),
          0,
        );
        await tx.studySessionItem.createMany({
          data: cards.map((card, index) => ({
            sessionId,
            cardId: card.id,
            position: nextPosition + index,
          })),
        });
        await tx.studySession.update({
          where: { id: sessionId },
          data: { targetCount: latest.items.length + cards.length },
        });
        return true;
      });
      if (appended) return;
    }
  }

  async getSession(
    userId: string,
    sessionId: string,
    now = new Date(),
  ): Promise<Record<string, unknown>> {
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId },
      include: { items: { orderBy: { position: 'asc' } } },
    });
    if (!session)
      throw new NotFoundException({
        code: 'STUDY_SESSION_NOT_FOUND',
        message: 'Занятие не найдено',
      });
    const settings = await this.settings.getEffectiveSettings(
      userId,
      session.deckId ?? undefined,
      now,
    );
    const day = this.days.getStudyDay(userId, now, settings);
    if (session.finishedAt === null && session.dayKey !== day.key) {
      await this.finishSession(userId, sessionId, now);
      return this.getSession(userId, sessionId, now);
    }
    const cards = session.items.length
      ? await this.prisma.card.findMany({
          where: {
            id: { in: session.items.map(({ cardId }) => cardId) },
            deck: { userId, ...(session.deckId ? { id: session.deckId } : {}) },
          },
        })
      : [];
    const byId = new Map(cards.map((card) => [card.id, card]));
    const items = session.items.map((item) => ({
      id: item.id,
      position: item.position,
      processedAt: item.processedAt,
      answerCount: item.answerCount,
      card: byId.get(item.cardId) ?? null,
    }));
    const overview = await this.queue.getOverview(
      userId,
      session.deckId ?? undefined,
      now,
    );
    return {
      id: session.id,
      deckId: session.deckId,
      cards: items
        .filter((item) => item.card)
        .map((item) => {
          const card = item.card!;
          const reviewHints = this.scheduler.getReviewHints(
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
            now,
            settings,
          );
          return {
            ...card,
            reviewHints,
            sessionItemId: item.id,
            processedAt: item.processedAt,
            answerCount: item.answerCount,
          };
        }),
      targetCount: session.targetCount,
      processedCount: session.items.filter((item) => item.processedAt !== null)
        .length,
      answerCount: session.answerCount,
      finishedAt: session.finishedAt,
      overview,
    };
  }

  async finishSession(userId: string, sessionId: string, now = new Date()) {
    const result = await this.prisma.studySession.updateMany({
      where: { id: sessionId, userId, finishedAt: null },
      data: { finishedAt: now },
    });
    if (!result.count) {
      const exists = await this.prisma.studySession.findFirst({
        where: { id: sessionId, userId },
        select: { id: true },
      });
      if (!exists)
        throw new NotFoundException({
          code: 'STUDY_SESSION_NOT_FOUND',
          message: 'Занятие не найдено',
        });
    }
    const session = await this.prisma.studySession.findFirst({
      where: { id: sessionId, userId },
    });
    return {
      id: sessionId,
      finishedAt: session?.finishedAt ?? now,
      overview: await this.queue.getOverview(
        userId,
        session?.deckId ?? undefined,
        now,
      ),
    };
  }
}
