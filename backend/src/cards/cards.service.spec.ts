import { CardsService } from './cards.service';
import { NotFoundException } from '@nestjs/common';
import { SchedulerService } from '../reviews/scheduler.service';
import { StudyDayService } from '../study/study-day.service';
import { StudySettingsService } from '../study/study-settings.service';
import { StudyQueueService } from '../study/study-queue.service';

describe('CardsService.update', () => {
  it('includes server-calculated hints in the due queue and card detail', async () => {
    const card = {
      id: 'card-1',
      repetitions: 2,
      intervalDays: 6,
      easeFactor: '2.5',
      dueAt: new Date('2026-11-01T12:00:00.000Z'),
    };
    const prisma = {
      card: {
        findMany: jest.fn().mockResolvedValue([card]),
        count: jest.fn().mockResolvedValue(1),
        findFirst: jest.fn().mockResolvedValue(card),
      },
    };
    const queue = {
      getOverview: jest.fn().mockResolvedValue({
        learningDueNow: 0,
        reviewAvailableToday: 1,
        newAvailableToday: 0,
      }),
      selectCards: jest.fn().mockResolvedValue([card]),
    };
    const service = new CardsService(
      prisma as never,
      new SchedulerService(),
      queue as never,
    );
    const due = await service.listDue('user-1', { page: 1, pageSize: 20 });
    expect(due.items[0].reviewHints).toEqual({
      again: '<10 минут',
      hard: '7 дней',
      good: '15 дней',
      easy: '21 день',
    });
    expect((await service.get('user-1', 'card-1')).reviewHints).toEqual(
      due.items[0].reviewHints,
    );
  });

  it('invalidates only the audio revision when the English example changes', async () => {
    const calls: Array<{
      where: { id: string; deck: { userId: string } };
      data: Record<string, unknown>;
    }> = [];
    const existing = {
      id: 'card-1',
      exampleEn: 'An old sentence.',
      audioAssetId: 'asset-1',
      repetitions: 0,
      intervalDays: 0,
      easeFactor: 2.5,
      dueAt: new Date('2026-11-01T12:00:00.000Z'),
    };
    const updated = {
      ...existing,
      exampleEn: 'A new sentence.',
      audioAssetId: null,
      audioRevision: 1,
      audioStatus: 'pending',
    };
    const prisma = {
      card: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(existing)
          .mockResolvedValueOnce(updated),
        updateMany: jest.fn((args: (typeof calls)[number]) => {
          calls.push(args);
          return Promise.resolve({ count: 1 });
        }),
      },
    };
    const settings = new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    );
    const service = new CardsService(
      prisma as never,
      new SchedulerService(),
      new StudyQueueService(prisma as never, settings, new StudyDayService()),
    );

    await service.update('user-1', 'card-1', { exampleEn: 'A new sentence.' });

    const update = calls[0];
    expect(update.where).toEqual({ id: 'card-1', deck: { userId: 'user-1' } });
    expect(update.data.audioRevision).toEqual({ increment: 1 });
    expect(update.data.audioStatus).toBe('pending');
    expect(update.data.audioAssetId).toBeNull();
  });

  it('returns the same not-found result for an unowned card without changing it', async () => {
    const prisma = {
      card: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn(),
      },
    };
    const settings = new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    );
    const service = new CardsService(
      prisma as never,
      new SchedulerService(),
      new StudyQueueService(prisma as never, settings, new StudyDayService()),
    );

    await expect(
      service.update('user-1', 'foreign-card', { word: 'new word' }),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.card.updateMany).not.toHaveBeenCalled();
  });
});
