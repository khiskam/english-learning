import { z } from 'zod';

const schema = z
  .object({
    NODE_ENV: z
      .enum(['development', 'test', 'production'])
      .default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    DATABASE_URL: z.string().url(),
    JWT_ACCESS_SECRET: z.string().min(32),
    JWT_REFRESH_SECRET: z.string().min(32),
    CSRF_SECRET: z.string().min(32),
    FRONTEND_ORIGINS: z.string().default('http://localhost:5173'),
    TTS_PROVIDER: z.enum(['piper', 'mock']).default('piper'),
    TTS_VOICE: z.string().default('en_US-lessac-medium'),
    PIPER_COMMAND: z.string().default('python3'),
    PIPER_MODEL: z.string().default('en_US-lessac-medium'),
    PIPER_DATA_DIR: z.string().default('/opt/piper-voices'),
    FFMPEG_COMMAND: z.string().default('ffmpeg'),
    AUDIO_STORAGE_PATH: z.string().default('storage/audio'),
  })
  .superRefine((config, context) => {
    if (config.NODE_ENV === 'production' && config.TTS_PROVIDER === 'mock') {
      context.addIssue({
        code: 'custom',
        path: ['TTS_PROVIDER'],
        message: 'mock TTS is only available outside production',
      });
    }
  });

export type AppEnvironment = z.infer<typeof schema>;

export function validateEnvironment(
  input: Record<string, unknown>,
): AppEnvironment {
  const parsed = schema.safeParse(input);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.')}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }
  return parsed.data;
}
