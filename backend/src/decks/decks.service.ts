import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { CreateDeckDto } from './dto/create-deck.dto';
import { UpdateDeckDto } from './dto/update-deck.dto';
import { StudyQueueService } from '../study/study-queue.service';

const deckSelect = {
  id: true,
  name: true,
  description: true,
  createdAt: true,
  updatedAt: true,
  _count: { select: { cards: true } },
};

@Injectable()
export class DecksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly queue: StudyQueueService,
  ) {}
  async list(userId: string) {
    const now = new Date();
    const decks = await this.prisma.deck.findMany({
      where: { userId },
      orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }],
      select: {
        ...deckSelect,
      },
    });
    return Promise.all(
      decks.map(async ({ _count, ...deck }) => {
        const overview = await this.queue.getOverview(userId, deck.id, now);
        return {
          ...deck,
          cardCount: _count.cards,
          ...overview,
          ...(await this.getDailyActivity(userId, deck.id, overview.studyDay)),
        };
      }),
    );
  }
  async get(userId: string, id: string) {
    const deck = await this.prisma.deck.findFirst({
      where: { id, userId },
      select: {
        ...deckSelect,
      },
    });
    if (!deck) throw this.notFound();
    const { _count, ...values } = deck;
    const overview = await this.queue.getOverview(userId, id);
    return {
      ...values,
      cardCount: _count.cards,
      ...overview,
      ...(await this.getDailyActivity(userId, id, overview.studyDay)),
    };
  }
  private async getDailyActivity(
    userId: string,
    deckId: string,
    day: { startsAt: Date; endsAt: Date },
  ) {
    const reviewsToday = await this.prisma.reviewLog.count({
      where: {
        card: { deck: { id: deckId, userId } },
        reviewedAt: { gte: day.startsAt, lt: day.endsAt },
      },
    });
    return { reviewsToday };
  }
  async create(userId: string, input: CreateDeckDto) {
    return this.prisma.deck.create({
      data: {
        userId,
        name: input.name.trim(),
        description: input.description?.trim() ?? '',
      },
      select: deckSelect,
    });
  }
  async update(userId: string, id: string, input: UpdateDeckDto) {
    const data = {
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(input.description !== undefined
        ? { description: input.description.trim() }
        : {}),
    };
    const result = await this.prisma.deck.updateMany({
      where: { id, userId },
      data,
    });
    if (result.count !== 1) throw this.notFound();
    return this.get(userId, id);
  }
  async remove(userId: string, id: string): Promise<void> {
    const result = await this.prisma.deck.deleteMany({ where: { id, userId } });
    if (result.count !== 1) throw this.notFound();
  }
  private notFound() {
    return new NotFoundException({
      code: 'DECK_NOT_FOUND',
      message: 'Колода не найдена',
    });
  }
}
