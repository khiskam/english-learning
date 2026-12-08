# Wordwise Frontend

React-приложение с колодами, тренировками и статистикой. Vite перенаправляет запросы `/api` на локальный NestJS по адресу `http://localhost:3000`. Адрес можно переопределить через `API_PROXY_TARGET`.

Для настройки PostgreSQL и API см. [локальный запуск](../README.md#локальный-запуск-frontend-и-backend). Из корня репозитория выполните:

```sh
pnpm install --frozen-lockfile
pnpm --filter @english-learning/frontend run dev
pnpm --filter @english-learning/frontend run test
```
