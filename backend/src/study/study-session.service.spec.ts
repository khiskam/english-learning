import { StudySessionService } from './study-session.service';
import { StudyQueueService } from './study-queue.service';
import { StudyDayService } from './study-day.service';
import { SchedulerService } from '../reviews/scheduler.service';
import { DEFAULT_STUDY_SETTINGS } from '../reviews/study-schedule.types';

describe('StudySessionService.startOrResume', () => {
  it.each([undefined, 'deck-1'])(
    'keeps 20 due reviews and 10 new words in one session (scope: %s)',
    async (deckId) => {
      const now = new Date('2026-11-04T12:00:00Z');
      const cards = Array.from({ length: 30 }, (_, index) => ({
        id: `card-${index}`,
        deckId: 'deck-1',
        studyState: index < 20 ? 'review' : 'new',
        repetitions: index < 20 ? 2 : 0,
        intervalDays: index < 20 ? 6 : 0,
        easeFactor: 2.5,
        learningStep: 0,
        firstStudiedAt: null,
        previousIntervalDays: null,
        dueAt: now,
        createdAt: now,
      }));
      const settings = {
        getEffectiveSettings: jest
          .fn()
          .mockResolvedValue(DEFAULT_STUDY_SETTINGS),
      };
      type SessionRecord = {
        id: string;
        userId: string;
        deckId: string | null;
        dayKey: string;
        targetCount: number;
        answerCount: number;
        finishedAt: Date | null;
        items: Array<{
          id: string;
          cardId: string;
          position: number;
          processedAt: null;
          answerCount: number;
        }>;
      };
      let record: SessionRecord | null = null;
      const prisma = {
        $transaction: jest.fn(),
        $queryRaw: jest.fn(),
        studySession: {
          findFirst: jest.fn(() => record),
          create: jest.fn(
            ({
              data,
            }: {
              data: Omit<SessionRecord, 'id' | 'answerCount' | 'items'> & {
                items: { create: Array<{ cardId: string; position: number }> };
              };
            }) => {
              record = {
                ...data,
                id: 'session-1',
                answerCount: 0,
                items: data.items.create.map((item, index) => ({
                  ...item,
                  id: `item-${index}`,
                  processedAt: null,
                  answerCount: 0,
                })),
              };
              return { id: record.id };
            },
          ),
        },
        studyDayCard: {
          findMany: jest.fn().mockResolvedValue([]),
          count: jest.fn().mockResolvedValue(0),
        },
        deck: { findMany: jest.fn().mockResolvedValue([{ id: 'deck-1' }]) },
        card: {
          count: jest.fn().mockResolvedValue(10),
          findMany: jest.fn(
            ({
              where,
              take,
            }: {
              where: {
                studyState?: string;
                id?: { in?: string[]; notIn?: string[] };
              };
              take?: number;
            }) =>
              cards
                .filter((card) =>
                  where.id?.in
                    ? where.id.in.includes(card.id)
                    : card.studyState === where.studyState &&
                      !where.id?.notIn?.includes(card.id),
                )
                .slice(0, take),
          ),
        },
      };
      prisma.$transaction.mockImplementation((run: (tx: unknown) => unknown) =>
        run(prisma),
      );
      const days = new StudyDayService();
      const queue = new StudyQueueService(
        prisma as never,
        settings as never,
        days,
      );
      jest.spyOn(queue, 'getOverview').mockResolvedValue({
        newAvailableToday: 10,
        reviewAvailableToday: 20,
        learningDueNow: 0,
        reviewBudgetRemaining: 100,
        reviewsOverLimit: 0,
        studyDay: { key: '2026-11-04' },
      } as never);
      const sessions = new StudySessionService(
        prisma as never,
        queue,
        settings as never,
        days,
        new SchedulerService(),
      );

      const session = await sessions.startOrResume('user-1', deckId, now);
      expect(session.targetCount).toBe(30);
      expect(session.cards).toHaveLength(30);
      expect(
        (session.cards as typeof cards).filter(
          (card) => card.studyState === 'review',
        ),
      ).toHaveLength(20);
      expect(
        (session.cards as typeof cards).filter(
          (card) => card.studyState === 'new',
        ),
      ).toHaveLength(10);
      const resumed = await sessions.startOrResume('user-1', deckId, now);
      expect(resumed.id).toBe(session.id);
      expect(resumed.cards).toHaveLength(30);
    },
  );
});
