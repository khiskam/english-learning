import {
  Body,
  Controller,
  Delete,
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
import { CreateCardDto } from './dto/create-card.dto';
import { DueCardsDto } from './dto/due-cards.dto';
import { ListCardsDto } from './dto/list-cards.dto';
import { UpdateCardDto } from './dto/update-card.dto';
import { CardsService } from './cards.service';

@ApiTags('cards')
@ApiCookieAuth('access_token')
@Controller('cards')
@UseGuards(AuthGuard)
export class CardsController {
  constructor(private readonly cards: CardsService) {}

  @Get('due')
  listDue(
    @CurrentUser() user: CurrentUserContext,
    @Query() query: DueCardsDto,
  ) {
    return this.cards.listDue(user.id, query);
  }

  @Get() list(
    @CurrentUser() user: CurrentUserContext,
    @Query() query: ListCardsDto,
  ) {
    return this.cards.list(user.id, query);
  }
  @Get(':id') get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.get(user.id, id);
  }
  @Post() create(
    @CurrentUser() user: CurrentUserContext,
    @Body() input: CreateCardDto,
  ) {
    return this.cards.create(user.id, input);
  }
  @Patch(':id') update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateCardDto,
  ) {
    return this.cards.update(user.id, id, input);
  }
  @Delete(':id') @HttpCode(204) remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.cards.remove(user.id, id);
  }
}
