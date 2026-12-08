import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { ReviewHistoryDto } from './dto/review-history.dto';
import { SubmitReviewDto } from './dto/submit-review.dto';
import { ReviewsService } from './reviews.service';

@ApiTags('reviews')
@ApiCookieAuth('access_token')
@UseGuards(AuthGuard)
@Controller()
export class ReviewsController {
  constructor(private readonly reviews: ReviewsService) {}
  @Post('cards/:id/reviews')
  @HttpCode(200)
  submit(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: SubmitReviewDto,
  ) {
    return this.reviews.submit(user.id, id, input);
  }
  @Get('reviews/history')
  history(
    @CurrentUser() user: CurrentUserContext,
    @Query() query: ReviewHistoryDto,
  ) {
    return this.reviews.history(user.id, query);
  }
}
