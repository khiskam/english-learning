import { DecksService } from './decks.service';

describe('DecksService.list', () => {
  it('reports answers during the study day alongside remaining study capacity', async () => {
    const startsAt = new Date('2026-11-01T04:00:00.000Z');
    const endsAt = new Date('2026-11-02T04:00:00.000Z');
    const prisma = {
      deck: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'deck-1',
            name: 'Phrasal Verbs',
            description: '',
            _count: { cards: 889 },
          },
        ]),
      },
      reviewLog: { count: jest.fn().mockResolvedValue(42) },
    };
    const queue = {
      getOverview: jest.fn().mockResolvedValue({
        newAvailableToday: 0,
        reviewAvailableToday: 0,
        newBacklog: 879,
        studyDay: { key: '2026-11-01', startsAt, endsAt },
      }),
    };

    const decks = await new DecksService(prisma as never, queue as never).list(
      'user-1',
    );

    expect(decks[0]).toMatchObject({
      cardCount: 889,
      reviewsToday: 42,
      newAvailableToday: 0,
      reviewAvailableToday: 0,
    });
    expect(prisma.reviewLog.count).toHaveBeenCalledWith({
      where: {
        card: { deck: { id: 'deck-1', userId: 'user-1' } },
        reviewedAt: { gte: startsAt, lt: endsAt },
      },
    });
  });
});
