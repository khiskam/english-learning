import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { UpdateStudySettingsDto } from './dto/update-study-settings.dto';
import { StudySettingsService } from './study-settings.service';
import { StudyQueueService } from './study-queue.service';
import { StudySessionService } from './study-session.service';
import {
  StartStudySessionDto,
  StudyOverviewQueryDto,
} from './dto/study-session.dto';

@ApiTags('study')
@ApiCookieAuth('access_token')
@UseGuards(AuthGuard)
@Controller()
export class StudyController {
  constructor(
    private readonly settings: StudySettingsService,
    private readonly queue: StudyQueueService,
    private readonly sessions: StudySessionService,
  ) {}

  @Get('study/overview')
  overview(
    @CurrentUser() user: CurrentUserContext,
    @Query() query: StudyOverviewQueryDto,
  ) {
    return this.queue.getOverview(user.id, query.deckId);
  }

  @Post('study/sessions')
  startSession(
    @CurrentUser() user: CurrentUserContext,
    @Body() input: StartStudySessionDto,
  ) {
    return this.sessions.startOrResume(user.id, input.deckId);
  }

  @Get('study/sessions/:id')
  getSession(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sessions.getSession(user.id, id);
  }

  @Post('study/sessions/:id/finish')
  @HttpCode(200)
  finishSession(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.sessions.finishSession(user.id, id);
  }

  @Get('study/settings')
  getSettings(@CurrentUser() user: CurrentUserContext) {
    return this.settings.getSettings(user.id);
  }

  @Patch('study/settings')
  updateSettings(
    @CurrentUser() user: CurrentUserContext,
    @Body() input: UpdateStudySettingsDto,
  ) {
    return this.settings.updateSettings(user.id, input);
  }

  @Get('decks/:id/study-settings')
  getDeckSettings(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) deckId: string,
  ) {
    return this.settings.getEffectiveSettings(user.id, deckId);
  }

  @Patch('decks/:id/study-settings')
  updateDeckSettings(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) deckId: string,
    @Body() input: UpdateStudySettingsDto,
  ) {
    return this.settings.updateDeckSettings(user.id, deckId, input);
  }
}
