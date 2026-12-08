export const TTS_PROVIDER = Symbol('TTS_PROVIDER');

export interface TtsProvider {
  readonly id: string;
  readonly model: string;
  synthesize(input: {
    text: string;
    voice: string;
    signal: AbortSignal;
  }): Promise<Buffer>;
}
