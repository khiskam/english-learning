import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { CreateCardDto } from './dto/create-card.dto';
import { ListCardsDto } from './dto/list-cards.dto';
import { UpdateCardDto } from './dto/update-card.dto';
import { DueCardsDto } from './dto/due-cards.dto';
import { SchedulerService } from '../reviews/scheduler.service';
import type { ScheduleState } from '../reviews/scheduler.service';
import { StudyQueueService } from '../study/study-queue.service';

const cardSelect = {
  id: true,
  deckId: true,
  word: true,
  definition: true,
  translation: true,
  exampleEn: true,
  exampleRu: true,
  repetitions: true,
  intervalDays: true,
  easeFactor: true,
  dueAt: true,
  reviewVersion: true,
  studyState: true,
  learningStep: true,
  firstStudiedAt: true,
  previousIntervalDays: true,
  audioStatus: true,
  audioRevision: true,
  wordAudioStatus: true,
  wordAudioRevision: true,
  createdAt: true,
  updatedAt: true,
};

@Injectable()
export class CardsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly scheduler: SchedulerService,
    private readonly queue: StudyQueueService,
  ) {}

  async list(userId: string, query: ListCardsDto) {
    const where: Prisma.CardWhereInput = {
      deck: { userId },
      ...(query.deckId ? { deckId: query.deckId } : {}),
      ...(query.search?.trim()
        ? { word: { contains: query.search.trim(), mode: 'insensitive' } }
        : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.card.findMany({
        where,
        select: cardSelect,
        orderBy: [{ word: 'asc' }, { id: 'asc' }],
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.card.count({ where }),
    ]);
    return {
      items: items.map((card) => this.withReviewHints(card)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async get(userId: string, id: string) {
    const card = await this.prisma.card.findFirst({
      where: { id, deck: { userId } },
      select: cardSelect,
    });
    if (!card) throw this.notFound();
    return this.withReviewHints(card);
  }

  async listDue(userId: string, query: DueCardsDto, now = new Date()) {
    const overview = await this.queue.getOverview(userId, query.deckId, now);
    const end = query.page * query.pageSize;
    const available = await this.queue.selectCards(
      userId,
      query.deckId,
      now,
      Math.min(end, 100),
    );
    const items = available.slice((query.page - 1) * query.pageSize, end);
    const total =
      overview.learningDueNow +
      overview.reviewAvailableToday +
      overview.newAvailableToday;
    return {
      items: items.map((card) => this.withReviewHints(card)),
      page: query.page,
      pageSize: query.pageSize,
      total,
    };
  }

  async create(userId: string, input: CreateCardDto) {
    const deck = await this.prisma.deck.findFirst({
      where: { id: input.deckId, userId },
      select: { id: true },
    });
    if (!deck)
      throw new NotFoundException({
        code: 'DECK_NOT_FOUND',
        message: 'Колода не найдена',
      });
    const card = await this.prisma.card.create({
      data: {
        deckId: deck.id,
        word: input.word.trim(),
        definition: input.definition?.trim() || null,
        translation: input.translation.trim(),
        exampleEn: input.exampleEn.trim(),
        exampleRu: input.exampleRu?.trim() || null,
        audioStatus: 'pending',
        wordAudioStatus: 'pending',
      },
      select: cardSelect,
    });
    return this.withReviewHints(card);
  }

  async update(userId: string, id: string, input: UpdateCardDto) {
    const current = await this.prisma.card.findFirst({
      where: { id, deck: { userId } },
      select: {
        id: true,
        word: true,
        exampleEn: true,
      },
    });
    if (!current) throw this.notFound();
    const wordChanged =
      input.word !== undefined && input.word.trim() !== current.word;
    const exampleChanged =
      input.exampleEn !== undefined &&
      input.exampleEn.trim() !== current.exampleEn;
    const data: Prisma.CardUpdateManyMutationInput = {
      ...(input.word !== undefined ? { word: input.word.trim() } : {}),
      ...(input.definition !== undefined
        ? { definition: input.definition?.trim() || null }
        : {}),
      ...(input.translation !== undefined
        ? { translation: input.translation.trim() }
        : {}),
      ...(input.exampleEn !== undefined
        ? { exampleEn: input.exampleEn.trim() }
        : {}),
      ...(input.exampleRu !== undefined
        ? { exampleRu: input.exampleRu?.trim() || null }
        : {}),
      ...(exampleChanged
        ? {
            audioRevision: { increment: 1 },
            audioStatus: 'pending',
            audioAssetId: null,
            audioGenerationStartedAt: null,
          }
        : {}),
      ...(wordChanged
        ? {
            wordAudioRevision: { increment: 1 },
            wordAudioStatus: 'pending',
            wordAudioAssetId: null,
            wordAudioGenerationStartedAt: null,
          }
        : {}),
    };
    const changed = await this.prisma.card.updateMany({
      where: { id, deck: { userId } },
      data,
    });
    if (changed.count !== 1) throw this.notFound();
    return this.get(userId, id);
  }

  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.card.deleteMany({
      where: { id, deck: { userId } },
    });
    if (result.count !== 1) throw this.notFound();
  }

  private notFound() {
    return new NotFoundException({
      code: 'CARD_NOT_FOUND',
      message: 'Карточка не найдена',
    });
  }

  private withReviewHints<
    T extends Omit<ScheduleState, 'easeFactor'> & { easeFactor: unknown },
  >(card: T) {
    return {
      ...card,
      reviewHints: this.scheduler.getReviewHints({
        ...card,
        easeFactor: Number(card.easeFactor),
      }),
    };
  }
}
