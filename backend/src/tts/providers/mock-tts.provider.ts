import { Injectable } from '@nestjs/common';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { TtsProvider } from './tts-provider.interface';

@Injectable()
export class MockTtsProvider implements TtsProvider {
  readonly id = 'mock';
  readonly model = 'fixture-v1';

  async synthesize(input: {
    text: string;
    voice: string;
    signal: AbortSignal;
  }): Promise<Buffer> {
    if (input.signal.aborted) throw new Error('TTS operation was cancelled');
    return readFile(join(process.cwd(), 'test/fixtures/mock.mp3'));
  }
}
