import { NotFoundException } from '@nestjs/common';
import { StudySettingsService } from './study-settings.service';
import { StudyDayService } from './study-day.service';

describe('StudySettingsService', () => {
  it('returns defaults when no settings row exists and creates it on first access', async () => {
    const prisma = {
      studySettings: {
        upsert: jest.fn().mockResolvedValue({ userId: 'user-1' }),
        update: jest.fn(),
      },
      deckStudySettings: { findUnique: jest.fn() },
      deck: { findFirst: jest.fn() },
    };
    const service = new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    );
    await expect(service.getEffectiveSettings('user-1')).resolves.toMatchObject(
      {
        newCardsPerDay: 10,
        reviewsPerDay: 100,
        sessionSize: 20,
        learningSteps: [1, 10],
      },
    );
    expect(prisma.studySettings.upsert).toHaveBeenCalled();
  });

  it('inherits deck fields but keeps explicit zero overrides', async () => {
    const prisma = {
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
          timezone: 'Europe/Moscow',
          dayStartHour: 4,
          pendingTimezone: null,
          pendingDayStartHour: null,
          pendingEffectiveAt: null,
        }),
        create: jest.fn(),
        update: jest.fn(),
      },
      deckStudySettings: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ newCardsPerDay: 0, reviewsPerDay: null }),
      },
      deck: { findFirst: jest.fn().mockResolvedValue({ id: 'deck-1' }) },
    };
    const settings = await new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    ).getEffectiveSettings('user-1', 'deck-1');
    expect(settings.newCardsPerDay).toBe(0);
    expect(settings.reviewsPerDay).toBe(100);
    expect(settings.timezone).toBe('Europe/Moscow');
  });

  it('does not reveal settings for another user’s deck', async () => {
    const prisma = {
      studySettings: {
        upsert: jest.fn().mockResolvedValue({ userId: 'user-1' }),
        update: jest.fn(),
      },
      deckStudySettings: { findUnique: jest.fn() },
      deck: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    const service = new StudySettingsService(
      prisma as never,
      new StudyDayService(),
    );
    await expect(
      service.getEffectiveSettings('user-1', 'foreign-deck'),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});
