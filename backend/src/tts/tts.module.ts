import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AudioStorageService } from './audio-storage.service';
import { PiperTtsProvider } from './providers/piper-tts.provider';
import { TTS_PROVIDER } from './providers/tts-provider.interface';
import { TtsService } from './tts.service';
import { MockTtsProvider } from './providers/mock-tts.provider';

@Module({
  providers: [
    AudioStorageService,
    PiperTtsProvider,
    MockTtsProvider,
    TtsService,
    {
      provide: TTS_PROVIDER,
      inject: [ConfigService, PiperTtsProvider, MockTtsProvider],
      useFactory: (
        config: ConfigService,
        piper: PiperTtsProvider,
        mock: MockTtsProvider,
      ) => (config.get<string>('TTS_PROVIDER') === 'mock' ? mock : piper),
    },
  ],
  exports: [AudioStorageService, TtsService],
})
export class TtsModule {}
