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
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { CreateDeckDto } from './dto/create-deck.dto';
import { UpdateDeckDto } from './dto/update-deck.dto';
import { DecksService } from './decks.service';

@ApiTags('decks')
@ApiCookieAuth('access_token')
@Controller('decks')
@UseGuards(AuthGuard)
export class DecksController {
  constructor(private readonly decks: DecksService) {}
  @Get() list(@CurrentUser() user: CurrentUserContext) {
    return this.decks.list(user.id);
  }
  @Get(':id') get(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.decks.get(user.id, id);
  }
  @Post() create(
    @CurrentUser() user: CurrentUserContext,
    @Body() input: CreateDeckDto,
  ) {
    return this.decks.create(user.id, input);
  }
  @Patch(':id') update(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() input: UpdateDeckDto,
  ) {
    return this.decks.update(user.id, id, input);
  }
  @Delete(':id') @HttpCode(204) remove(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.decks.remove(user.id, id);
  }
}
