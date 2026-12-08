# Wordwise

Wordwise is a web app for learning English words and expressions with spaced repetition. The interface is in Russian, and the study material is in English.

- Build flashcard decks with translations, definitions, and example sentences.
- Listen to words and examples with audio generated locally by Piper.
- Rate how easily you recalled each answer. Wordwise schedules your next review and shows your progress in the statistics view.
- Set daily limits for new cards and reviews, with optional overrides for individual decks.

**Tech stack** · React, TypeScript, Vite, NestJS, Prisma, PostgreSQL, Docker Compose.

[Quick start](#quick-start-with-docker-compose) · [Local development](#local-development) · [Checks](#checks) · [Import cards](#import-cards-from-xlsx)

![Wordwise review screen showing a sample flashcard, audio controls, and four rating buttons](docs/study-preview.png)

## Requirements

- Docker with Docker Compose v2 for the containerized setup.
- Node.js 24.15 or later and pnpm 10.28.1 for local development. To generate audio outside Docker, you also need Python 3.11 or later, FFmpeg, and Piper with a downloaded voice model.

## Quick start with Docker Compose

1. From the repository root, copy the environment template.

   ```sh
   cp .env.example .env
   ```

   Set `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, and `CSRF_SECRET` to three different random values of at least 32 characters each. Run `openssl rand -base64 36` once per secret.

2. Build and start the services.

   ```sh
   docker compose up --build
   ```

3. Open the app, create an account, and sign in. [Wordwise](http://localhost:8080) · [Swagger UI](http://localhost:8080/api/docs)

Compose waits for PostgreSQL to become ready, applies the Prisma migrations, and checks the API before starting the frontend. PostgreSQL data and private MP3 files live in separate named volumes (`postgres-data` and `audio-data`). `docker compose down` stops the services and keeps both volumes. `docker compose down -v` deletes them.

The first backend build installs Piper and downloads the `en_US-lessac-medium` voice. Audio generation runs locally.

## Local development

1. Install dependencies from the repository root.

   ```sh
   pnpm install --frozen-lockfile
   ```

2. Set up the root `.env` file and its three secrets as described in the [Docker quick start](#quick-start-with-docker-compose), then start PostgreSQL.

   ```sh
   docker compose up -d postgres
   ```

3. Copy the environment file to `backend/.env` so Prisma and NestJS use the same settings.

   ```sh
   cp .env backend/.env
   ```

   In `backend/.env`, set the host in `DATABASE_URL` to `localhost` and use the same database name, username, and password as the Compose service. Set the Piper and FFmpeg commands and point `PIPER_DATA_DIR` to the directory containing the downloaded `en_US-lessac-medium` model. [Piper CLI setup](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/CLI.md)

4. Generate the Prisma client and apply migrations.

   ```sh
   pnpm --filter @english-learning/backend run db:generate
   pnpm --filter @english-learning/backend run db:migrate
   ```

5. Start the backend and frontend in separate terminals.

   ```sh
   pnpm --filter @english-learning/backend run start:dev
   pnpm --filter @english-learning/frontend run dev
   ```

   [Frontend on port 5173](http://localhost:5173) · [Swagger UI on port 3000](http://localhost:3000/api/docs)

## Configuration

Use `.env.example` as a template and keep real credentials in your local `.env` files.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL for the app |
| `DATABASE_URL_TEST` | PostgreSQL URL for the separate test database. Its name must contain `test` as a segment, as in `english_learning_test`. |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` | Three distinct secrets of at least 32 characters each |
| `FRONTEND_ORIGINS` | Comma-separated list of allowed origins |
| `TTS_PROVIDER` | Use `piper` for real audio. `mock` is available outside production. |
| `TTS_VOICE`, `PIPER_MODEL`, `PIPER_DATA_DIR` | Voice, model, and model directory settings |
| `PIPER_COMMAND`, `FFMPEG_COMMAND` | Commands that invoke Piper and FFmpeg |
| `AUDIO_STORAGE_PATH` | Private directory for generated MP3 files |

The access cookie expires after 15 minutes and the refresh cookie after seven days. Both use `HttpOnly`. Refreshing a session rotates its token hash atomically. Requests that modify data pass Origin and CSRF checks.

## Checks

GitHub Actions runs linting, type checks, frontend and backend tests, and builds on pushes to `main` and on pull requests. After installing dependencies and generating the Prisma client, run the same checks locally from the repository root.

```sh
pnpm lint
pnpm typecheck
pnpm test
pnpm build
docker compose config --quiet
```

### Backend end-to-end tests

Apply migrations to a separate test database before running the suite. The test runner requires `DATABASE_URL_TEST` and validates the `test` segment in the database name. The migration command reads `DATABASE_URL`.

```sh
docker compose --profile test up -d postgres-test
DATABASE_URL='postgresql://cards:cards@localhost:5433/english_learning_test?schema=public' \
  pnpm --filter @english-learning/backend run db:migrate
DATABASE_URL_TEST='postgresql://cards:cards@localhost:5433/english_learning_test?schema=public' \
  pnpm --filter @english-learning/backend run test:e2e
```

### Browser tests

Start the test database and apply its migrations as shown in the [backend test setup](#backend-end-to-end-tests). With `backend/.env` configured as described in [Local development](#local-development), start a separate API from the repository root. Playwright uses the mock TTS provider and an MP3 fixture.

```sh
NODE_ENV=test PORT=3001 TTS_PROVIDER=mock \
  DATABASE_URL='postgresql://cards:cards@localhost:5433/english_learning_test?schema=public' \
  FRONTEND_ORIGINS=http://127.0.0.1:5173 \
  AUDIO_STORAGE_PATH="$(mktemp -d)" \
  pnpm --filter @english-learning/backend run start:dev
```

In a second terminal, install Chromium and run the browser tests.

```sh
pnpm --filter @english-learning/frontend run test:e2e:install
API_PROXY_TARGET=http://127.0.0.1:3001 pnpm --filter @english-learning/frontend run test:e2e
```

## Application behavior

- `GET /api/health` returns `{ "status": "ok" }`. Swagger UI is available at `/api/docs`.
- Register in the web interface and sign in after creating the account. Each account can access its own data. Requests for missing resources or resources owned by another account return `404`.
- Saving a card and generating its audio are separate operations. You can generate audio or retry a failed generation after saving the card.
- By default, you can study up to 10 new cards and complete up to 100 reviews each day. Change the daily limits and learning steps in Study Settings (`Настройки обучения`). A deck can inherit the global limits or use its own.
- The first **Good** rating on a new card schedules a learning step in under 10 minutes. Once the card completes its short learning steps, the scheduler moves it to an interval measured in days. When several short steps are due, the app picks the next card at random. Progress persists across reloads.
- The app saves review history and scheduling updates in a single transaction. It stores timestamps in UTC and uses the configured time zone and study-day start for daily limits and charts. Changes to either setting take effect after the current study day ends.
- The scheduling migration preserves existing review history, due dates, and card versions. Cards with an empty review history become new cards. Cards whose last rating was **Again** move to relearning.
- Card API responses include `reviewHints` for all four ratings (`again`, `hard`, `good`, `easy`). The server computes those hints with the same scheduler that saves the review. Submitting a rating returns updated hints.
- Generated MP3s are available through an authenticated endpoint. Deleting a card or editing its example detaches the audio asset. Unused assets remain in the shared cache, so the audio directory can grow over time.
- Password recovery, email verification, AI-generated vocabulary, and background job processing are outside the current scope.

## Project structure

```text
backend/            NestJS REST API, Prisma schema and migrations, Jest
frontend/           React and Vite app, Vitest, Playwright
docs/               Project requirements, plans, and screenshots
scripts/            Card import and conversion tools
docker-compose.yml  App and test services
```

## Import cards from XLSX

Use `scripts/import_phrasal_verbs.py` to load cards into an existing deck. Create a deck in Wordwise and copy its UUID from the deck page URL. The script prompts for your email and password. For non-interactive runs, set `WORDWISE_EMAIL` and `WORDWISE_PASSWORD`.

Pass the workbook path with `--file` and the destination UUID with `--deck-id`. The first worksheet must have these four headers in order.

| Header | Contents |
| --- | --- |
| `Выражение` | English word or expression |
| `Перевод` | Translation |
| `Описание на английском` | English definition |
| `Пример` | Example sentence |

For older workbooks, rename the first header to `Выражение` before importing. The Anki converter already writes these headers.

Run a dry run first to see the import summary. Replace `DECK_UUID` with your deck's UUID.

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id DECK_UUID
```

When the summary looks right, apply the import.

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id DECK_UUID --apply
```

To generate audio during the import, add one or both audio flags. The dry run shows how many audio clips would be generated. With `--apply`, the script reports progress and skips audio that is already ready.

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id DECK_UUID \
  --apply --generate-example-audio --generate-word-audio
```

For local development, the default API URL is `http://localhost:3000` and the default origin is `http://localhost:5173`. With Docker Compose, use `--api-url http://localhost:8080 --origin http://localhost:8080`. You can also set `WORDWISE_API_URL` and `WORDWISE_ORIGIN`.

The script skips cards with an existing match in the same deck after normalizing the expression and translation. If an error occurs, it reports the spreadsheet row and stops. Rerun the command to import the remaining cards.

## Convert Anki notes to XLSX

The converter finds note types with the fields `Вопрос`, `Ответ`, `Remark`, and `Sample`. If several matching types contain notes, the converter lists their IDs. Pass the desired ID with `--note-type-id`.

Use a styled XLSX template containing one worksheet and one table.

```sh
python3 scripts/convert_practical_idioms_to_xlsx.py \
  --db collection.anki2 --template template.xlsx --output cards.xlsx
```
