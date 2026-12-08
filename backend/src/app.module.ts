import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { ConfigModule } from '@nestjs/config';
import { ThrottlerModule } from '@nestjs/throttler';
import { validateEnvironment } from './common/config/env.schema';
import { CsrfGuard } from './common/security/csrf.guard';
import { CsrfService } from './common/security/csrf.service';
import { HealthController } from './health/health.controller';
import { PrismaModule } from './prisma/prisma.module';
import { JwtModule } from '@nestjs/jwt';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { AuthGuard } from './auth/auth.guard';
import { UsersController } from './users/users.controller';
import { UsersService } from './users/users.service';
import { DecksController } from './decks/decks.controller';
import { DecksService } from './decks/decks.service';
import { CardsController } from './cards/cards.controller';
import { CardsService } from './cards/cards.service';
import { SchedulerService } from './reviews/scheduler.service';
import { ReviewsService } from './reviews/reviews.service';
import { ReviewsController } from './reviews/reviews.controller';
import { StatisticsService } from './statistics/statistics.service';
import { StatisticsController } from './statistics/statistics.controller';
import { TtsModule } from './tts/tts.module';
import { TtsController } from './tts/tts.controller';
import { StudyController } from './study/study.controller';
import { StudySettingsService } from './study/study-settings.service';
import { StudyDayService } from './study/study-day.service';
import { StudyQueueService } from './study/study-queue.service';
import { StudySessionService } from './study/study-session.service';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, validate: validateEnvironment }),
    JwtModule.register({}),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 60 }]),
    PrismaModule,
    TtsModule,
  ],
  controllers: [
    HealthController,
    AuthController,
    UsersController,
    DecksController,
    CardsController,
    ReviewsController,
    StatisticsController,
    TtsController,
    StudyController,
  ],
  providers: [
    AuthService,
    AuthGuard,
    UsersService,
    DecksService,
    CardsService,
    SchedulerService,
    ReviewsService,
    StatisticsService,
    StudySettingsService,
    StudyDayService,
    StudyQueueService,
    StudySessionService,
    CsrfService,
    { provide: APP_GUARD, useClass: CsrfGuard },
  ],
})
export class AppModule {}
