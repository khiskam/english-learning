import {
  Inject,
  Injectable,
  NotFoundException,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createHash } from 'node:crypto';
import type {
  AudioAsset,
  AudioStatus,
  Prisma,
} from '../generated/prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { AudioStorageService } from './audio-storage.service';
import { isMp3 } from './providers/piper-tts.provider';
import { TTS_PROVIDER } from './providers/tts-provider.interface';
import type { TtsProvider } from './providers/tts-provider.interface';

type AudioPart = 'word' | 'example';
type AudioResult = { audioStatus: AudioStatus; audioRevision: number };
type AudioState = {
  text: string;
  revision: number;
  status: AudioStatus;
  assetId: string | null;
  asset: { storageKey: string; contentHash: string } | null;
};
type OwnedAudioCard = {
  id: string;
  word: string;
  exampleEn: string;
  audioRevision: number;
  audioStatus: AudioStatus;
  audioAssetId: string | null;
  audioAsset: { storageKey: string; contentHash: string } | null;
  wordAudioRevision: number;
  wordAudioStatus: AudioStatus;
  wordAudioAssetId: string | null;
  wordAudioAsset: { storageKey: string; contentHash: string } | null;
};

@Injectable()
export class TtsService implements OnModuleInit {
  private static readonly inFlight = new Map<string, Promise<AudioAsset>>();
  private readonly voice: string;
  private readonly timeoutMs = 30_000;

  constructor(
    private readonly prisma: PrismaService,
    @Inject(TTS_PROVIDER) private readonly provider: TtsProvider,
    private readonly storage: AudioStorageService,
    private readonly config: ConfigService,
  ) {
    this.voice = config.getOrThrow<string>('TTS_VOICE');
  }

  async onModuleInit(): Promise<void> {
    const staleBefore = new Date(Date.now() - this.timeoutMs);
    const pending = await this.prisma.card.findMany({
      where: {
        OR: [
          {
            audioStatus: 'pending',
            audioGenerationStartedAt: { lt: staleBefore },
          },
          {
            wordAudioStatus: 'pending',
            wordAudioGenerationStartedAt: { lt: staleBefore },
          },
        ],
      },
      select: {
        id: true,
        audioStatus: true,
        audioGenerationStartedAt: true,
        wordAudioStatus: true,
        wordAudioGenerationStartedAt: true,
        deck: { select: { userId: true } },
      },
      take: 25,
    });
    for (const card of pending) {
      const exampleIsStale =
        card.audioStatus === 'pending' &&
        card.audioGenerationStartedAt !== null &&
        card.audioGenerationStartedAt < staleBefore;
      const wordIsStale =
        card.wordAudioStatus === 'pending' &&
        card.wordAudioGenerationStartedAt !== null &&
        card.wordAudioGenerationStartedAt < staleBefore;
      if (exampleIsStale)
        void this.generateForCard(card.deck.userId, card.id, 'example').catch(
          () => undefined,
        );
      if (wordIsStale)
        void this.generateForCard(card.deck.userId, card.id, 'word').catch(
          () => undefined,
        );
    }
  }

  async generateForCard(
    userId: string,
    cardId: string,
    part: AudioPart = 'example',
  ): Promise<AudioResult> {
    const card = await this.findOwnedCard(userId, cardId);
    if (!card) throw this.notFound();
    const state = this.getAudioState(card, part);
    const text = state.text.trim().normalize('NFC');
    const contentHash = this.contentHash(text);
    const revisionFilter =
      part === 'word'
        ? { wordAudioRevision: state.revision }
        : { audioRevision: state.revision };
    const pendingData: Prisma.CardUpdateManyMutationInput =
      part === 'word'
        ? {
            wordAudioStatus: 'pending',
            wordAudioGenerationStartedAt: new Date(),
          }
        : { audioStatus: 'pending', audioGenerationStartedAt: new Date() };
    try {
      if (
        state.status === 'ready' &&
        state.assetId &&
        state.asset &&
        state.asset.contentHash === contentHash &&
        (await this.storage.exists(state.asset.storageKey))
      ) {
        return { audioStatus: 'ready', audioRevision: state.revision };
      }
      const cached = await this.prisma.audioAsset.findUnique({
        where: { contentHash },
      });
      if (cached && (await this.storage.exists(cached.storageKey))) {
        return this.attachAsset(userId, cardId, state.revision, cached, part);
      }

      const pending = await this.prisma.card.updateMany({
        where: { id: cardId, deck: { userId }, ...revisionFilter },
        data: pendingData,
      });
      if (pending.count !== 1)
        return this.getCurrentStatus(userId, cardId, part);

      const asset = await this.singleFlight(contentHash, () =>
        this.createAsset(contentHash, text),
      );
      return this.attachAsset(userId, cardId, state.revision, asset, part);
    } catch {
      const failureData: Prisma.CardUpdateManyMutationInput =
        part === 'word'
          ? {
              wordAudioStatus: 'failed',
              wordAudioGenerationStartedAt: null,
            }
          : { audioStatus: 'failed', audioGenerationStartedAt: null };
      const failure = await this.prisma.card.updateMany({
        where: { id: cardId, deck: { userId }, ...revisionFilter },
        data: failureData,
      });
      if (failure.count === 1)
        return { audioStatus: 'failed', audioRevision: state.revision };
      return this.getCurrentStatus(userId, cardId, part);
    }
  }

  async getAudioForCard(
    userId: string,
    cardId: string,
    part: AudioPart = 'example',
  ): Promise<{ storageKey: string; contentHash: string }> {
    const card = await this.findOwnedCard(userId, cardId);
    if (!card) throw this.notFound();
    const state = this.getAudioState(card, part);
    if (state.status !== 'ready' || !state.assetId || !state.asset)
      throw this.notFound();
    if (!(await this.storage.exists(state.asset.storageKey)))
      throw this.notFound();
    return {
      storageKey: state.asset.storageKey,
      contentHash: state.asset.contentHash,
    };
  }

  private async attachAsset(
    userId: string,
    cardId: string,
    revision: number,
    asset: AudioAsset,
    part: AudioPart,
  ): Promise<AudioResult> {
    const revisionFilter =
      part === 'word'
        ? { wordAudioRevision: revision }
        : { audioRevision: revision };
    const data: Prisma.CardUncheckedUpdateManyInput =
      part === 'word'
        ? {
            wordAudioAssetId: asset.id,
            wordAudioStatus: 'ready',
            wordAudioGenerationStartedAt: null,
          }
        : {
            audioAssetId: asset.id,
            audioStatus: 'ready',
            audioGenerationStartedAt: null,
          };
    const updated = await this.prisma.$transaction(async (tx) =>
      tx.card.updateMany({
        where: { id: cardId, deck: { userId }, ...revisionFilter },
        data,
      }),
    );
    if (updated.count === 1)
      return { audioStatus: 'ready', audioRevision: revision };
    return this.getCurrentStatus(userId, cardId, part);
  }

  private async createAsset(
    contentHash: string,
    text: string,
  ): Promise<AudioAsset> {
    const prior = await this.prisma.audioAsset.findUnique({
      where: { contentHash },
    });
    if (prior && (await this.storage.exists(prior.storageKey))) return prior;
    const controller = new AbortController();
    let timer: NodeJS.Timeout | undefined;
    const timeout = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        controller.abort();
        reject(new Error('TTS provider timed out'));
      }, this.timeoutMs);
    });
    try {
      const buffer = await Promise.race([
        this.provider.synthesize({
          text,
          voice: this.voice,
          signal: controller.signal,
        }),
        timeout,
      ]);
      if (!isMp3(buffer))
        throw new Error('The TTS provider returned invalid MP3 data');
      const storageKey = await this.storage.writeAtomic(contentHash, buffer);
      return this.prisma.audioAsset.upsert({
        where: { contentHash },
        create: {
          contentHash,
          storageKey,
          mimeType: 'audio/mpeg',
          byteSize: buffer.length,
        },
        update: { storageKey, mimeType: 'audio/mpeg', byteSize: buffer.length },
      });
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  private singleFlight(
    contentHash: string,
    operation: () => Promise<AudioAsset>,
  ): Promise<AudioAsset> {
    const existing = TtsService.inFlight.get(contentHash);
    if (existing) return existing;
    const current = operation().finally(() => {
      if (TtsService.inFlight.get(contentHash) === current)
        TtsService.inFlight.delete(contentHash);
    });
    TtsService.inFlight.set(contentHash, current);
    return current;
  }

  private getAudioState(card: OwnedAudioCard, part: AudioPart): AudioState {
    return part === 'word'
      ? {
          text: card.word,
          revision: card.wordAudioRevision,
          status: card.wordAudioStatus,
          assetId: card.wordAudioAssetId,
          asset: card.wordAudioAsset,
        }
      : {
          text: card.exampleEn,
          revision: card.audioRevision,
          status: card.audioStatus,
          assetId: card.audioAssetId,
          asset: card.audioAsset,
        };
  }

  private async findOwnedCard(
    userId: string,
    cardId: string,
  ): Promise<OwnedAudioCard | null> {
    return this.prisma.card.findFirst({
      where: { id: cardId, deck: { userId } },
      select: {
        id: true,
        word: true,
        exampleEn: true,
        audioRevision: true,
        audioStatus: true,
        audioAssetId: true,
        audioAsset: { select: { storageKey: true, contentHash: true } },
        wordAudioRevision: true,
        wordAudioStatus: true,
        wordAudioAssetId: true,
        wordAudioAsset: { select: { storageKey: true, contentHash: true } },
      },
    });
  }

  private async getCurrentStatus(
    userId: string,
    cardId: string,
    part: AudioPart,
  ): Promise<AudioResult> {
    const card = await this.prisma.card.findFirst({
      where: { id: cardId, deck: { userId } },
      select: {
        wordAudioStatus: true,
        wordAudioRevision: true,
        audioStatus: true,
        audioRevision: true,
      },
    });
    if (!card) throw this.notFound();
    return part === 'word'
      ? {
          audioStatus: card.wordAudioStatus,
          audioRevision: card.wordAudioRevision,
        }
      : { audioStatus: card.audioStatus, audioRevision: card.audioRevision };
  }

  private contentHash(text: string): string {
    return createHash('sha256')
      .update(
        JSON.stringify({
          text,
          provider: this.provider.id,
          model: this.provider.model,
          voice: this.voice,
          format: 'mp3',
          bitrate: 128,
        }),
      )
      .digest('hex');
  }

  private notFound() {
    return new NotFoundException({
      code: 'CARD_NOT_FOUND',
      message: 'Карточка или аудио не найдены',
    });
  }
}
