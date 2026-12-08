import {
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { ApiCookieAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import { AuthGuard } from '../auth/auth.guard';
import type { CurrentUserContext } from '../auth/auth.guard';
import { CurrentUser } from '../auth/current-user.decorator';
import { AudioStorageService } from './audio-storage.service';
import { TtsService } from './tts.service';

@ApiTags('audio')
@ApiCookieAuth('access_token')
@Controller('cards/:id/audio')
@UseGuards(AuthGuard)
export class TtsController {
  constructor(
    private readonly tts: TtsService,
    private readonly storage: AudioStorageService,
  ) {}

  @Post('generate')
  @HttpCode(HttpStatus.OK)
  generate(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tts.generateForCard(user.id, id, 'example');
  }

  @Post('generate/word')
  @HttpCode(HttpStatus.OK)
  generateWord(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tts.generateForCard(user.id, id, 'word');
  }

  @Post('generate/example')
  @HttpCode(HttpStatus.OK)
  generateExample(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.tts.generateForCard(user.id, id, 'example');
  }

  @Get('word')
  async getWordAudio(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    await this.streamAudio(user.id, id, 'word', request, response);
  }

  @Get()
  async getAudio(
    @CurrentUser() user: CurrentUserContext,
    @Param('id', ParseUUIDPipe) id: string,
    @Req() request: Request,
    @Res() response: Response,
  ): Promise<void> {
    await this.streamAudio(user.id, id, 'example', request, response);
  }

  private async streamAudio(
    userId: string,
    id: string,
    part: 'word' | 'example',
    request: Request,
    response: Response,
  ): Promise<void> {
    const asset = await this.tts.getAudioForCard(userId, id, part);
    try {
      const file = await this.storage.read(
        asset.storageKey,
        request.header('range'),
      );
      response
        .status(file.status)
        .set({
          'Content-Type': 'audio/mpeg',
          'Content-Length': String(file.buffer.length),
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, max-age=0, must-revalidate',
          ETag: file.etag,
          'Cross-Origin-Resource-Policy': 'same-site',
          ...(file.status === 206
            ? {
                'Content-Range': `bytes ${file.start}-${file.end}/${file.total}`,
              }
            : {}),
        })
        .send(file.buffer);
    } catch (error) {
      if (!(error instanceof RangeError)) throw error;
      response
        .status(416)
        .set({
          'Content-Range': error.message,
          'Accept-Ranges': 'bytes',
          'Cache-Control': 'private, no-store',
        })
        .end();
    }
  }
}
