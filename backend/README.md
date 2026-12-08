# Backend

The Wordwise REST API, built with NestJS. Install dependencies with pnpm from the monorepo root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @english-learning/backend run db:generate
pnpm --filter @english-learning/backend run db:migrate
pnpm --filter @english-learning/backend run start:dev
```

See the root [`README.md`](../README.md) and the [`.env.example`](../.env.example) template for environment variables. Local development requires PostgreSQL, Python with Piper TTS, and FFmpeg. Run the checks and build from the repository root.

```sh
pnpm --filter @english-learning/backend run lint
pnpm --filter @english-learning/backend run typecheck
pnpm --filter @english-learning/backend run build
```
