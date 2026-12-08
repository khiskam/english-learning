import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createReadStream } from 'node:fs';
import { mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { randomUUID } from 'node:crypto';

export type AudioFileResponse = {
  buffer: Buffer;
  status: 200 | 206;
  total: number;
  start: number;
  end: number;
  etag: string;
};

@Injectable()
export class AudioStorageService {
  private readonly root: string;
  constructor(config: ConfigService) {
    this.root = resolve(
      config.get<string>('AUDIO_STORAGE_PATH') ??
        join(process.cwd(), 'storage', 'audio'),
    );
  }

  async writeAtomic(contentHash: string, buffer: Buffer): Promise<string> {
    if (!/^[a-f0-9]{64}$/.test(contentHash))
      throw new Error('Invalid audio content hash');
    await mkdir(this.root, { recursive: true });
    const key = `${contentHash}-${randomUUID()}.mp3`;
    const target = this.filePath(key);
    const temporary = join(this.root, `.${contentHash}.${randomUUID()}.tmp`);
    try {
      await writeFile(temporary, buffer, { flag: 'wx', mode: 0o600 });
      await rename(temporary, target);
    } finally {
      await rm(temporary, { force: true });
    }
    return key;
  }

  async exists(storageKey: string): Promise<boolean> {
    try {
      await stat(this.filePath(storageKey));
      return true;
    } catch {
      return false;
    }
  }

  async delete(storageKey: string): Promise<void> {
    await rm(this.filePath(storageKey), { force: true });
  }

  async read(storageKey: string, range?: string): Promise<AudioFileResponse> {
    const filePath = this.filePath(storageKey);
    const details = await stat(filePath);
    const total = details.size;
    let start = 0;
    let end = total - 1;
    let status: 200 | 206 = 200;
    if (range) {
      const match = /^bytes=(\d*)-(\d*)$/.exec(range);
      if (!match || (!match[1] && !match[2]))
        throw new RangeError(`bytes */${total}`);
      if (!match[1]) {
        const suffixLength = Number(match[2]);
        if (suffixLength <= 0) throw new RangeError(`bytes */${total}`);
        start = Math.max(0, total - suffixLength);
      } else {
        start = Number(match[1]);
        if (match[2]) end = Number(match[2]);
      }
      if (start >= total || end < start)
        throw new RangeError(`bytes */${total}`);
      end = Math.min(end, total - 1);
      status = 206;
    }
    const full = await readFile(filePath);
    return {
      buffer: full.subarray(start, end + 1),
      status,
      total,
      start,
      end,
      etag: `"${storageKey.slice(0, 64)}"`,
    };
  }

  createReadStream(storageKey: string) {
    return createReadStream(this.filePath(storageKey));
  }

  private filePath(storageKey: string): string {
    if (!/^[a-f0-9]{64}-[a-f0-9-]{36}\.mp3$/.test(storageKey))
      throw new Error('Invalid audio storage key');
    const path = resolve(this.root, storageKey);
    if (!path.startsWith(`${this.root}/`))
      throw new Error('Audio path escaped storage root');
    return path;
  }
}
