# Backend

NestJS REST API для приложения Wordwise. Установка зависимостей выполняется из корня монорепозитория через pnpm.

```sh
pnpm install --frozen-lockfile
pnpm --filter @english-learning/backend run db:generate
pnpm --filter @english-learning/backend run db:migrate
pnpm --filter @english-learning/backend run start:dev
```

Переменные окружения описаны в корневом [`README.md`](../README.md) и шаблоне [`.env.example`](../.env.example). Для локального запуска нужны PostgreSQL, Python с Piper TTS и FFmpeg. Проверки и сборка запускаются из корня:

```sh
pnpm --filter @english-learning/backend run lint
pnpm --filter @english-learning/backend run typecheck
pnpm --filter @english-learning/backend run build
```
