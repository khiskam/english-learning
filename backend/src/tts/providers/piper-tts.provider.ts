import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { TtsProvider } from './tts-provider.interface';

@Injectable()
export class PiperTtsProvider implements TtsProvider {
  readonly id = 'piper';
  readonly model: string;
  private readonly command: string;
  private readonly modelDir: string;
  private readonly ffmpeg: string;

  constructor(config: ConfigService) {
    this.model = config.get<string>('PIPER_MODEL') ?? 'en_US-lessac-medium';
    this.command = config.get<string>('PIPER_COMMAND') ?? 'python3';
    this.modelDir = config.get<string>('PIPER_DATA_DIR') ?? '/opt/piper-voices';
    this.ffmpeg = config.get<string>('FFMPEG_COMMAND') ?? 'ffmpeg';
  }

  async synthesize(input: {
    text: string;
    voice: string;
    signal: AbortSignal;
  }): Promise<Buffer> {
    const directory = await mkdtemp(join(tmpdir(), 'english-cards-tts-'));
    const wavPath = join(directory, 'output.wav');
    const mp3Path = join(directory, 'output.mp3');
    try {
      await this.run(
        this.command,
        [
          '-m',
          'piper',
          '-m',
          input.voice || this.model,
          '--data-dir',
          this.modelDir,
          '-f',
          wavPath,
        ],
        input.text,
        input.signal,
      );
      await this.run(
        this.ffmpeg,
        [
          '-hide_banner',
          '-loglevel',
          'error',
          '-y',
          '-i',
          wavPath,
          '-codec:a',
          'libmp3lame',
          '-b:a',
          '128k',
          mp3Path,
        ],
        undefined,
        input.signal,
      );
      const mp3 = await readFile(mp3Path);
      if (!isMp3(mp3))
        throw new Error('Piper output could not be converted to MP3');
      return mp3;
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  }

  private run(
    command: string,
    args: string[],
    input: string | undefined,
    signal: AbortSignal,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      if (signal.aborted)
        return reject(new Error('TTS operation was cancelled'));
      const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'pipe'] });
      let stderr = '';
      child.stderr.setEncoding('utf8');
      child.stderr.on('data', (chunk: string) => {
        stderr = `${stderr}${chunk}`.slice(-3000);
      });
      const abort = () => child.kill('SIGTERM');
      signal.addEventListener('abort', abort, { once: true });
      child.once('error', (error) => {
        signal.removeEventListener('abort', abort);
        reject(error);
      });
      child.once('close', (code) => {
        signal.removeEventListener('abort', abort);
        if (code === 0) resolve();
        else
          reject(
            new Error(
              `TTS process failed (${code ?? 'cancelled'}): ${stderr.trim() || 'no details'}`,
            ),
          );
      });
      if (input !== undefined) child.stdin.end(input);
      else child.stdin.end();
    });
  }
}

export function isMp3(buffer: Buffer): boolean {
  return (
    buffer.length >= 4 &&
    (buffer.subarray(0, 3).toString('ascii') === 'ID3' ||
      (buffer[0] === 0xff && (buffer[1] & 0xe0) === 0xe0))
  );
}
