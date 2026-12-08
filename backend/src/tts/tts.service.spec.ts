import { TtsService } from './tts.service';

describe('TtsService.generateForCard', () => {
  it('stores MP3 audio and only attaches it to the current card revision', async () => {
    const card = {
      id: 'card-1',
      word: 'Improve',
      exampleEn: 'A short sentence.',
      audioRevision: 3,
      audioStatus: 'pending',
      audioAssetId: null,
    };
    const transaction = {
      audioAsset: { upsert: jest.fn().mockResolvedValue({ id: 'asset-1' }) },
      card: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      card: {
        findFirst: jest.fn().mockResolvedValue(card),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      audioAsset: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue({ id: 'asset-1' }),
      },
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const provider = {
      id: 'test-provider',
      model: 'test-model',
      synthesize: jest.fn().mockResolvedValue(Buffer.from('ID3mock-mp3')),
    };
    const storage = {
      writeAtomic: jest.fn().mockResolvedValue('a'.repeat(64) + '.mp3'),
      exists: jest.fn(),
    };
    const service = new TtsService(
      prisma as never,
      provider,
      storage as never,
      { getOrThrow: () => 'en-US-Test' } as never,
    );

    const result = await service.generateForCard('user-1', 'card-1');

    expect(result).toEqual({ audioStatus: 'ready', audioRevision: 3 });
    expect(storage.writeAtomic).toHaveBeenCalledWith(
      expect.any(String),
      Buffer.from('ID3mock-mp3'),
    );
    expect(transaction.card.updateMany).toHaveBeenCalledTimes(1);
  });

  it('marks the current revision failed when the provider rejects', async () => {
    const prisma = {
      card: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'card-1',
          word: 'Improve',
          exampleEn: 'A short sentence.',
          audioRevision: 0,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      audioAsset: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const provider = {
      id: 'test-provider',
      model: 'test-model',
      synthesize: jest.fn().mockRejectedValue(new Error('provider offline')),
    };
    const storage = { writeAtomic: jest.fn(), exists: jest.fn() };
    const service = new TtsService(
      prisma as never,
      provider,
      storage as never,
      { getOrThrow: () => 'en-US-Test' } as never,
    );

    await expect(service.generateForCard('user-1', 'card-1')).resolves.toEqual({
      audioStatus: 'failed',
      audioRevision: 0,
    });
    expect(prisma.card.updateMany).toHaveBeenCalledTimes(2);
    expect(storage.writeAtomic).not.toHaveBeenCalled();
  });

  it('shares concurrent synthesis for identical text and model', async () => {
    let finishSynthesis!: (buffer: Buffer) => void;
    const provider = {
      id: 'test-provider',
      model: 'test-model',
      synthesize: jest.fn(
        () =>
          new Promise<Buffer>((resolve) => {
            finishSynthesis = resolve;
          }),
      ),
    };
    const asset = {
      id: 'asset-shared',
      contentHash: 'a'.repeat(64),
      storageKey: `${'a'.repeat(64)}.mp3`,
      mimeType: 'audio/mpeg',
      byteSize: 12,
      createdAt: new Date(),
    };
    const cards = ['card-a', 'card-b'].map((id) => ({
      id,
      word: 'Improve',
      exampleEn: 'The same sentence.',
      audioRevision: 0,
      audioStatus: 'pending',
      audioAssetId: null,
      audioAsset: null,
    }));
    const transaction = {
      card: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const prisma = {
      card: {
        findFirst: jest.fn(({ where }: { where: { id: string } }) =>
          Promise.resolve(cards.find((card) => card.id === where.id) ?? null),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUnique: jest.fn(),
      },
      audioAsset: {
        findUnique: jest.fn().mockResolvedValue(null),
        upsert: jest.fn().mockResolvedValue(asset),
      },
      $transaction: jest.fn(
        (callback: (tx: typeof transaction) => Promise<unknown>) =>
          callback(transaction),
      ),
    };
    const storage = {
      writeAtomic: jest.fn().mockResolvedValue(asset.storageKey),
      exists: jest.fn(),
    };
    const service = new TtsService(
      prisma as never,
      provider,
      storage as never,
      { getOrThrow: () => 'en-US-Test' } as never,
    );

    const first = service.generateForCard('user-1', 'card-a');
    const second = service.generateForCard('user-2', 'card-b');
    await new Promise((resolve) => setImmediate(resolve));
    finishSynthesis(Buffer.from('ID3mock-mp3'));

    await expect(Promise.all([first, second])).resolves.toEqual([
      { audioStatus: 'ready', audioRevision: 0 },
      { audioStatus: 'ready', audioRevision: 0 },
    ]);
    expect(provider.synthesize).toHaveBeenCalledTimes(1);
    expect(storage.writeAtomic).toHaveBeenCalledTimes(1);
  });

  it('times out a provider that does not settle after its abort signal', async () => {
    const prisma = {
      card: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'card-1',
          word: 'Improve',
          exampleEn: 'A short sentence.',
          audioRevision: 0,
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      audioAsset: { findUnique: jest.fn().mockResolvedValue(null) },
    };
    const provider = {
      id: 'test-provider',
      model: 'test-model',
      synthesize: jest.fn(() => new Promise<Buffer>(() => undefined)),
    };
    const service = new TtsService(
      prisma as never,
      provider,
      { writeAtomic: jest.fn(), exists: jest.fn() } as never,
      { getOrThrow: () => 'en-US-Test' } as never,
    );
    Object.defineProperty(service, 'timeoutMs', { value: 1 });

    await expect(service.generateForCard('user-1', 'card-1')).resolves.toEqual({
      audioStatus: 'failed',
      audioRevision: 0,
    });
  });
});
