import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '../generated/prisma/client';
import type { StudySettingsModel } from '../generated/prisma/models/StudySettings';
import { PrismaService } from '../prisma/prisma.service';
import {
  DEFAULT_STUDY_SETTINGS,
  type EffectiveStudySettings,
} from '../reviews/study-schedule.types';
import { StudyDayService } from './study-day.service';
import { UpdateStudySettingsDto } from './dto/update-study-settings.dto';

type StudySettingsData = Pick<
  Prisma.StudySettingsUpdateInput,
  | 'newCardsPerDay'
  | 'reviewsPerDay'
  | 'sessionSize'
  | 'learningSteps'
  | 'relearningSteps'
  | 'graduatingIntervalDays'
  | 'easyIntervalDays'
  | 'newOrder'
  | 'newAfterReviewLimit'
>;
type DeckStudySettingsData = Pick<
  Prisma.DeckStudySettingsCreateInput,
  | 'newCardsPerDay'
  | 'reviewsPerDay'
  | 'sessionSize'
  | 'learningSteps'
  | 'relearningSteps'
  | 'graduatingIntervalDays'
  | 'easyIntervalDays'
  | 'newOrder'
  | 'newAfterReviewLimit'
>;

@Injectable()
export class StudySettingsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly days: StudyDayService,
  ) {}

  async getSettings(userId: string, now = new Date()) {
    const settings = await this.getEffectiveSettings(userId, undefined, now);
    const day = this.days.getStudyDay(userId, now, settings);
    const row = await this.getOrCreate(userId);
    return {
      ...settings,
      startsAt: day.startsAt,
      endsAt: day.endsAt,
      pendingTimezone: row.pendingTimezone,
      pendingDayStartHour: row.pendingDayStartHour,
      pendingEffectiveAt: row.pendingEffectiveAt,
    };
  }

  async getEffectiveSettings(
    userId: string,
    deckId?: string,
    now = new Date(),
  ): Promise<EffectiveStudySettings> {
    const base = await this.getOrCreate(userId);
    let active = base;
    if (base.pendingEffectiveAt && base.pendingEffectiveAt <= now) {
      active = await this.prisma.studySettings.update({
        where: { userId },
        data: {
          timezone: base.pendingTimezone ?? base.timezone,
          dayStartHour: base.pendingDayStartHour ?? base.dayStartHour,
          pendingTimezone: null,
          pendingDayStartHour: null,
          pendingEffectiveAt: null,
        },
      });
    }
    const defaults = this.fromRow(active);
    if (!deckId) return defaults;
    const deck = await this.prisma.deck.findFirst({
      where: { id: deckId, userId },
      select: { id: true },
    });
    if (!deck)
      throw new NotFoundException({
        code: 'DECK_NOT_FOUND',
        message: 'Колода не найдена',
      });
    const override = await this.prisma.deckStudySettings.findUnique({
      where: { deckId },
    });
    if (!override) return defaults;
    return {
      ...defaults,
      newCardsPerDay: override.newCardsPerDay ?? defaults.newCardsPerDay,
      reviewsPerDay: override.reviewsPerDay ?? defaults.reviewsPerDay,
      sessionSize: override.sessionSize ?? defaults.sessionSize,
      graduatingIntervalDays:
        override.graduatingIntervalDays ?? defaults.graduatingIntervalDays,
      easyIntervalDays: override.easyIntervalDays ?? defaults.easyIntervalDays,
      newOrder: override.newOrder === 'random' ? 'random' : defaults.newOrder,
      newAfterReviewLimit:
        override.newAfterReviewLimit ?? defaults.newAfterReviewLimit,
      ...(override.learningSteps
        ? { learningSteps: this.numberArray(override.learningSteps) }
        : {}),
      ...(override.relearningSteps
        ? { relearningSteps: this.numberArray(override.relearningSteps) }
        : {}),
    };
  }

  async updateSettings(
    userId: string,
    input: UpdateStudySettingsDto,
    now = new Date(),
  ) {
    const current = await this.getOrCreate(userId);
    this.validateInput(input, current.graduatingIntervalDays, false);
    const timezone =
      input.timezone ?? current.pendingTimezone ?? current.timezone;
    const dayStartHour =
      input.dayStartHour ?? current.pendingDayStartHour ?? current.dayStartHour;
    const changesBoundary =
      timezone !== current.timezone || dayStartHour !== current.dayStartHour;
    const boundaryWasEdited =
      input.timezone !== undefined || input.dayStartHour !== undefined;
    const currentSettings = this.fromRow(current);
    const boundary = this.days.getStudyDay(userId, now, currentSettings);
    return this.prisma.studySettings.update({
      where: { userId },
      data: {
        ...this.toData(input),
        ...(changesBoundary
          ? {
              timezone: current.timezone,
              dayStartHour: current.dayStartHour,
              pendingTimezone: timezone,
              pendingDayStartHour: dayStartHour,
              pendingEffectiveAt: boundary.endsAt,
            }
          : boundaryWasEdited
            ? {
                pendingTimezone: null,
                pendingDayStartHour: null,
                pendingEffectiveAt: null,
              }
            : {}),
      },
    });
  }

  async updateDeckSettings(
    userId: string,
    deckId: string,
    input: UpdateStudySettingsDto,
  ) {
    const deck = await this.prisma.deck.findFirst({
      where: { id: deckId, userId },
      select: { id: true },
    });
    if (!deck)
      throw new NotFoundException({
        code: 'DECK_NOT_FOUND',
        message: 'Колода не найдена',
      });
    const base = await this.getOrCreate(userId);
    this.validateInput(input, base.graduatingIntervalDays, true);
    if (input.timezone !== undefined || input.dayStartHour !== undefined) {
      throw new BadRequestException({
        code: 'INVALID_DECK_STUDY_SETTINGS',
        message:
          'Часовой пояс и начало учебного дня задаются в общих настройках',
      });
    }
    const data = this.toDeckData(input);
    return this.prisma.deckStudySettings.upsert({
      where: { deckId },
      create: { deckId, ...data },
      update: data,
    });
  }

  private async getOrCreate(userId: string) {
    return this.prisma.studySettings.upsert({
      where: { userId },
      create: { userId },
      update: {},
    });
  }

  private fromRow(row: StudySettingsModel): EffectiveStudySettings {
    return {
      ...DEFAULT_STUDY_SETTINGS,
      newCardsPerDay:
        row.newCardsPerDay ?? DEFAULT_STUDY_SETTINGS.newCardsPerDay,
      reviewsPerDay: row.reviewsPerDay ?? DEFAULT_STUDY_SETTINGS.reviewsPerDay,
      sessionSize: row.sessionSize ?? DEFAULT_STUDY_SETTINGS.sessionSize,
      learningSteps: this.numberArray(
        row.learningSteps ?? DEFAULT_STUDY_SETTINGS.learningSteps,
      ),
      relearningSteps: this.numberArray(
        row.relearningSteps ?? DEFAULT_STUDY_SETTINGS.relearningSteps,
      ),
      graduatingIntervalDays:
        row.graduatingIntervalDays ??
        DEFAULT_STUDY_SETTINGS.graduatingIntervalDays,
      easyIntervalDays:
        row.easyIntervalDays ?? DEFAULT_STUDY_SETTINGS.easyIntervalDays,
      timezone: row.timezone ?? DEFAULT_STUDY_SETTINGS.timezone,
      dayStartHour: row.dayStartHour ?? DEFAULT_STUDY_SETTINGS.dayStartHour,
      newOrder:
        row.newOrder === 'random' ? 'random' : DEFAULT_STUDY_SETTINGS.newOrder,
      newAfterReviewLimit:
        row.newAfterReviewLimit ?? DEFAULT_STUDY_SETTINGS.newAfterReviewLimit,
    };
  }

  private numberArray(value: unknown): number[] {
    return Array.isArray(value) ? value.map(Number) : [];
  }

  private toData(input: UpdateStudySettingsDto): StudySettingsData {
    return {
      ...(input.newCardsPerDay != null
        ? { newCardsPerDay: input.newCardsPerDay }
        : {}),
      ...(input.reviewsPerDay != null
        ? { reviewsPerDay: input.reviewsPerDay }
        : {}),
      ...(input.sessionSize != null ? { sessionSize: input.sessionSize } : {}),
      ...(input.learningSteps != null
        ? { learningSteps: input.learningSteps }
        : {}),
      ...(input.relearningSteps != null
        ? {
            relearningSteps: input.relearningSteps,
          }
        : {}),
      ...(input.graduatingIntervalDays != null
        ? { graduatingIntervalDays: input.graduatingIntervalDays }
        : {}),
      ...(input.easyIntervalDays != null
        ? { easyIntervalDays: input.easyIntervalDays }
        : {}),
      ...(input.newOrder != null ? { newOrder: input.newOrder } : {}),
      ...(input.newAfterReviewLimit != null
        ? { newAfterReviewLimit: input.newAfterReviewLimit }
        : {}),
    };
  }

  private toDeckData(input: UpdateStudySettingsDto): DeckStudySettingsData {
    return {
      ...(input.newCardsPerDay !== undefined
        ? { newCardsPerDay: input.newCardsPerDay }
        : {}),
      ...(input.reviewsPerDay !== undefined
        ? { reviewsPerDay: input.reviewsPerDay }
        : {}),
      ...(input.sessionSize !== undefined
        ? { sessionSize: input.sessionSize }
        : {}),
      ...(input.learningSteps !== undefined
        ? {
            learningSteps:
              input.learningSteps === null
                ? Prisma.DbNull
                : input.learningSteps,
          }
        : {}),
      ...(input.relearningSteps !== undefined
        ? {
            relearningSteps:
              input.relearningSteps === null
                ? Prisma.DbNull
                : input.relearningSteps,
          }
        : {}),
      ...(input.graduatingIntervalDays !== undefined
        ? { graduatingIntervalDays: input.graduatingIntervalDays }
        : {}),
      ...(input.easyIntervalDays !== undefined
        ? { easyIntervalDays: input.easyIntervalDays }
        : {}),
      ...(input.newOrder !== undefined ? { newOrder: input.newOrder } : {}),
      ...(input.newAfterReviewLimit !== undefined
        ? { newAfterReviewLimit: input.newAfterReviewLimit }
        : {}),
    };
  }

  private validateInput(
    input: UpdateStudySettingsDto,
    graduatingIntervalDays: number,
    allowNull: boolean,
  ) {
    if (!allowNull) {
      const values = input as unknown as Record<string, unknown>;
      if (Object.values(values).some((value) => value === null)) {
        throw new BadRequestException({
          code: 'INVALID_STUDY_SETTINGS',
          message: 'Общие настройки не могут быть пустыми',
        });
      }
    }
    const steps = input.learningSteps;
    if (
      steps &&
      steps.some((value, index) => index > 0 && value <= steps[index - 1])
    ) {
      throw new BadRequestException({
        code: 'INVALID_STUDY_SETTINGS',
        message: 'Шаги обучения должны идти по возрастанию',
      });
    }
    const relearning = input.relearningSteps;
    if (
      relearning &&
      relearning.some(
        (value, index) => index > 0 && value <= relearning[index - 1],
      )
    ) {
      throw new BadRequestException({
        code: 'INVALID_STUDY_SETTINGS',
        message: 'Шаги переучивания должны идти по возрастанию',
      });
    }
    const graduating = input.graduatingIntervalDays ?? graduatingIntervalDays;
    if (
      input.easyIntervalDays !== undefined &&
      input.easyIntervalDays !== null &&
      input.easyIntervalDays < graduating
    ) {
      throw new BadRequestException({
        code: 'INVALID_STUDY_SETTINGS',
        message: 'Интервал «Легко» не может быть меньше интервала обучения',
      });
    }
    if (input.timezone && !this.days.isValidTimezone(input.timezone)) {
      throw new BadRequestException({
        code: 'INVALID_TIMEZONE',
        message: 'Укажите существующий часовой пояс IANA',
      });
    }
  }
}
