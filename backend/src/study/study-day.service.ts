import { Injectable } from '@nestjs/common';
import type { EffectiveStudySettings } from '../reviews/study-schedule.types';

export type StudyDay = { key: string; startsAt: Date; endsAt: Date };
type LocalDateTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

@Injectable()
export class StudyDayService {
  getStudyDay(
    _userId: string,
    now: Date,
    settings: Pick<EffectiveStudySettings, 'timezone' | 'dayStartHour'>,
  ): StudyDay {
    const local = this.localParts(now, settings.timezone);
    const date = new Date(Date.UTC(local.year, local.month - 1, local.day));
    if (local.hour < settings.dayStartHour)
      date.setUTCDate(date.getUTCDate() - 1);
    const start: LocalDateTime = {
      year: date.getUTCFullYear(),
      month: date.getUTCMonth() + 1,
      day: date.getUTCDate(),
      hour: settings.dayStartHour,
      minute: 0,
      second: 0,
    };
    const next = new Date(date);
    next.setUTCDate(next.getUTCDate() + 1);
    const end: LocalDateTime = {
      year: next.getUTCFullYear(),
      month: next.getUTCMonth() + 1,
      day: next.getUTCDate(),
      hour: settings.dayStartHour,
      minute: 0,
      second: 0,
    };
    return {
      key: this.dateKey(date),
      startsAt: this.toUtc(start, settings.timezone),
      endsAt: this.toUtc(end, settings.timezone),
    };
  }

  scheduleReviewDate(
    now: Date,
    intervalDays: number,
    settings: Pick<EffectiveStudySettings, 'timezone' | 'dayStartHour'>,
  ): Date {
    const day = this.getStudyDay('', now, settings);
    const target = this.getStudyDay('', day.startsAt, settings);
    const local = this.localParts(target.startsAt, settings.timezone);
    const date = new Date(Date.UTC(local.year, local.month - 1, local.day));
    date.setUTCDate(date.getUTCDate() + Math.max(0, intervalDays));
    return this.toUtc(
      {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: settings.dayStartHour,
        minute: 0,
        second: 0,
      },
      settings.timezone,
    );
  }

  shiftStudyDay(
    startsAt: Date,
    offsetDays: number,
    settings: Pick<EffectiveStudySettings, 'timezone' | 'dayStartHour'>,
  ): StudyDay {
    const local = this.localParts(startsAt, settings.timezone);
    const date = new Date(Date.UTC(local.year, local.month - 1, local.day));
    date.setUTCDate(date.getUTCDate() + offsetDays);
    const shifted = this.toUtc(
      {
        year: date.getUTCFullYear(),
        month: date.getUTCMonth() + 1,
        day: date.getUTCDate(),
        hour: settings.dayStartHour,
        minute: 0,
        second: 0,
      },
      settings.timezone,
    );
    return this.getStudyDay('', shifted, settings);
  }

  isValidTimezone(timezone: string): boolean {
    try {
      new Intl.DateTimeFormat('en', { timeZone: timezone });
      return true;
    } catch {
      return false;
    }
  }

  private localParts(date: Date, timezone: string): LocalDateTime {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: timezone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hourCycle: 'h23',
    }).formatToParts(date);
    const value = Object.fromEntries(
      parts.map((part) => [part.type, part.value]),
    );
    return {
      year: Number(value.year),
      month: Number(value.month),
      day: Number(value.day),
      hour: Number(value.hour),
      minute: Number(value.minute),
      second: Number(value.second),
    };
  }

  private toUtc(local: LocalDateTime, timezone: string): Date {
    const target = Date.UTC(
      local.year,
      local.month - 1,
      local.day,
      local.hour,
      local.minute,
      local.second,
    );
    let guess = target;
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const actual = this.localParts(new Date(guess), timezone);
      const represented = Date.UTC(
        actual.year,
        actual.month - 1,
        actual.day,
        actual.hour,
        actual.minute,
        actual.second,
      );
      const delta = target - represented;
      if (delta === 0) break;
      guess += delta;
    }
    return new Date(guess);
  }

  private dateKey(date: Date): string {
    return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, '0')}-${String(date.getUTCDate()).padStart(2, '0')}`;
  }
}
