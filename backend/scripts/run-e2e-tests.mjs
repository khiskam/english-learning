import 'dotenv/config';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { dirname, resolve } from 'node:path';

const testDatabaseUrl = process.env.DATABASE_URL_TEST;
if (!testDatabaseUrl) {
  throw new Error(
    'DATABASE_URL_TEST is required. E2E tests never fall back to DATABASE_URL.',
  );
}

let databaseName;
try {
  databaseName = decodeURIComponent(new URL(testDatabaseUrl).pathname.slice(1));
} catch {
  throw new Error('DATABASE_URL_TEST must be a valid PostgreSQL URL.');
}
if (!/(?:^|[_-])test(?:$|[_-])/i.test(databaseName)) {
  throw new Error(
    `Refusing E2E tests against database "${databaseName}"; its name must include a separate test segment.`,
  );
}

process.env.DATABASE_URL = testDatabaseUrl;
process.env.NODE_ENV = 'test';
process.env.TTS_PROVIDER = 'mock';
process.env.JWT_ACCESS_SECRET ??= 'test-access-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET ??= 'test-refresh-secret-at-least-32-characters';
process.env.CSRF_SECRET ??= 'test-csrf-secret-at-least-32-characters-long';
process.env.FRONTEND_ORIGINS ??= 'http://127.0.0.1:5173';
const require = createRequire(import.meta.url);
const jestEntry = require.resolve('jest');
const jestPath = resolve(dirname(jestEntry), '..', 'bin', 'jest.js');
const result = spawnSync(
  process.execPath,
  ['--experimental-vm-modules', jestPath, ...process.argv.slice(2)],
  {
    stdio: 'inherit',
    env: process.env,
  },
);
if (result.error) throw result.error;
process.exitCode = result.status ?? 1;
