import { StudyDayService } from './study-day.service';

describe('StudyDayService', () => {
  const service = new StudyDayService();

  it('changes the Moscow study day at 04:00 local time', () => {
    const before = service.getStudyDay(
      'user-1',
      new Date('2026-11-01T00:59:00Z'),
      { timezone: 'Europe/Moscow', dayStartHour: 4 },
    );
    const at = service.getStudyDay('user-1', new Date('2026-11-01T01:00:00Z'), {
      timezone: 'Europe/Moscow',
      dayStartHour: 4,
    });
    expect(before.key).toBe('2026-10-31');
    expect(before.startsAt.toISOString()).toBe('2026-10-31T01:00:00.000Z');
    expect(at.key).toBe('2026-11-01');
    expect(at.startsAt.toISOString()).toBe('2026-11-01T01:00:00.000Z');
  });

  it.each([
    ['2026-03-28T03:00:00.000Z', '2026-03-29T02:00:00.000Z', 23],
    ['2026-10-24T02:00:00.000Z', '2026-10-25T03:00:00.000Z', 25],
  ])(
    'uses local calendar boundaries across a %s DST transition',
    (start, end, hours) => {
      const studyDay = service.getStudyDay('user-1', new Date(start), {
        timezone: 'Europe/Berlin',
        dayStartHour: 4,
      });
      expect(studyDay.startsAt.toISOString()).toBe(start);
      expect(studyDay.endsAt.toISOString()).toBe(end);
      expect(
        (studyDay.endsAt.getTime() - studyDay.startsAt.getTime()) / 3_600_000,
      ).toBe(hours);
    },
  );
});
