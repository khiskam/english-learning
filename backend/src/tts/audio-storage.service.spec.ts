import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { AudioStorageService } from './audio-storage.service';

describe('AudioStorageService', () => {
  let directory: string;
  let storage: AudioStorageService;
  const hash = 'a'.repeat(64);
  const audio = Buffer.from('ID3-audio-content');

  beforeEach(async () => {
    directory = await mkdtemp(join(tmpdir(), 'english-cards-storage-test-'));
    storage = new AudioStorageService({ get: () => directory } as never);
  });

  afterEach(async () => rm(directory, { recursive: true, force: true }));

  it('writes a private hash-keyed file and serves a byte range', async () => {
    const key = await storage.writeAtomic(hash, audio);
    expect(key).toMatch(new RegExp(`^${hash}-[a-f0-9-]{36}\\.mp3$`));

    const response = await storage.read(key, 'bytes=2-5');
    expect(response.status).toBe(206);
    expect(response.total).toBe(audio.length);
    expect(response.start).toBe(2);
    expect(response.end).toBe(5);
    expect(response.buffer).toEqual(audio.subarray(2, 6));
    expect(response.etag).toBe(`"${hash}"`);
  });

  it('supports suffix ranges and rejects traversal or invalid ranges', async () => {
    const key = await storage.writeAtomic(hash, audio);
    const response = await storage.read(key, 'bytes=-4');
    expect(response.buffer).toEqual(audio.subarray(-4));
    await expect(storage.read('../outside.mp3')).rejects.toThrow(
      'Invalid audio storage key',
    );
    await expect(storage.read(key, 'bytes=999-')).rejects.toBeInstanceOf(
      RangeError,
    );
    await expect(storage.writeAtomic('../bad', audio)).rejects.toThrow(
      'Invalid audio content hash',
    );
    await expect(storage.delete('../outside.mp3')).rejects.toThrow(
      'Invalid audio storage key',
    );
  });
});
