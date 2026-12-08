import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ActivityQueryDto } from './dto/activity-query.dto';
import { StatisticsService } from './statistics.service';

@ApiTags('statistics')
@ApiCookieAuth('access_token')
@Controller('statistics')
@UseGuards(AuthGuard)
export class StatisticsController {
  constructor(private readonly statistics: StatisticsService) {}
  @Get() summary(@CurrentUser() user: CurrentUserContext) {
    return this.statistics.getSummary(user.id);
  }
  @Get('activity') activity(
    @CurrentUser() user: CurrentUserContext,
    @Query() query: ActivityQueryDto,
  ) {
    return this.statistics.getActivity(user.id, query.days);
  }
}
