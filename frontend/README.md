# Wordwise Frontend

The React app for managing decks, reviewing flashcards, and tracking study progress. Vite proxies `/api` requests to the local NestJS server at `http://localhost:3000`. Set `API_PROXY_TARGET` to use a different address.

Follow the [local development instructions](../README.md#local-development) to set up PostgreSQL and the API. Run these commands from the repository root.

```sh
pnpm install --frozen-lockfile
pnpm --filter @english-learning/frontend run dev
pnpm --filter @english-learning/frontend run test
```
