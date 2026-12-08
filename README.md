# Wordwise

Веб-приложение для изучения английских слов и выражений с интервальными повторениями. Интерфейс на русском, слова и примеры на английском.

- Собирайте свои колоды с переводами, определениями и примерами.
- Слушайте произношение слов и примеров. Озвучка работает локально через Piper.
- Оценивайте, насколько легко вспомнили слово. Wordwise рассчитает следующий интервал и покажет прогресс в статистике.
- Настраивайте дневные лимиты новых карточек и повторений для всего приложения и отдельных колод.

**Стек** · React, TypeScript, Vite, NestJS, Prisma, PostgreSQL, Docker Compose.

[Быстрый запуск](#быстрый-запуск-через-docker-compose) · [Локальная разработка](#локальный-запуск-frontend-и-backend) · [Проверки](#проверки) · [Импорт карточек](#импорт-карточек-из-xlsx)

![Экран повторения Wordwise с демонстрационной карточкой, озвучкой и четырьмя оценками](docs/study-preview.png)

## Требования

- Для запуска в контейнерах нужен Docker с Docker Compose v2.
- Для локальной разработки нужны Node.js 24.15+ и pnpm 10.28.1. Для озвучки вне Docker также нужны Python 3.11+, FFmpeg и Piper с загруженной голосовой моделью.

## Быстрый запуск через Docker Compose

1. Создайте локальный env-файл и задайте три разных секрета длиной не менее 32 символов:

   ```sh
   cp .env.example .env
   ```

   Замените `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` и `CSRF_SECRET` случайными значениями. Для генерации можно использовать `openssl rand -base64 36` трижды.

2. Запустите сервисы:

   ```sh
   docker compose up --build
   ```

3. Откройте [http://localhost:8080](http://localhost:8080). Создайте аккаунт на экране регистрации, затем войдите. Swagger доступен по адресу [http://localhost:8080/api/docs](http://localhost:8080/api/docs).

Compose ждёт готовности PostgreSQL, применяет Prisma-миграции перед запуском API и проверяет готовность API до запуска интерфейса. Данные PostgreSQL и приватные MP3 хранятся в отдельных томах (`postgres-data`, `audio-data`). После `docker compose down` данные сохраняются. Команда `docker compose down -v` удаляет БД и аудио.

Первый build backend образа занимает больше времени: он устанавливает Piper и загружает голос `en_US-lessac-medium`. Внешний TTS API не используется.

## Локальный запуск frontend и backend

1. Установите зависимости из корня:

   ```sh
   pnpm install --frozen-lockfile
   ```

2. Запустите PostgreSQL:

   ```sh
   docker compose up -d postgres
   ```

3. Скопируйте env в backend, чтобы Prisma и NestJS увидели один набор переменных. В `backend/.env` оставьте `DATABASE_URL` с хостом `localhost`, создайте три секрета и задайте путь к установленным Piper, модели и FFmpeg:

   ```sh
   cp .env.example backend/.env
   ```

   Сгенерируйте клиент и примените миграции:

   ```sh
   pnpm --filter @english-learning/backend run db:generate
   pnpm --filter @english-learning/backend run db:migrate
   ```

4. В двух терминалах запустите backend и frontend:

   ```sh
   pnpm --filter @english-learning/backend run start:dev
   pnpm --filter @english-learning/frontend run dev
   ```

   Frontend доступен на `http://localhost:5173`, API — на `http://localhost:3000/api`, Swagger — на `http://localhost:3000/api/docs`.

Если backend запускается напрямую, установите Piper по [инструкции Piper](https://github.com/OHF-Voice/piper1-gpl/blob/main/docs/CLI.md), загрузите модель `en_US-lessac-medium` и убедитесь, что FFmpeg доступен в `PATH`. Контейнерный запуск включает эти зависимости и служит воспроизводимым вариантом.

## Конфигурация

Основные параметры задаются через переменные окружения. Шаблон находится в `.env.example`; секреты туда помещать нельзя.

| Переменная | Назначение |
|---|---|
| `DATABASE_URL` | PostgreSQL URL для приложения |
| `DATABASE_URL_TEST` | отдельная тестовая БД; имя должно содержать отдельный сегмент `test` |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `CSRF_SECRET` | независимые секреты длиной от 32 символов |
| `FRONTEND_ORIGINS` | список разрешённых origin через запятую |
| `TTS_PROVIDER` | `piper` для приложения; `mock` допускается только вне production |
| `TTS_VOICE`, `PIPER_MODEL`, `PIPER_DATA_DIR` | параметры голоса и каталога модели |
| `PIPER_COMMAND`, `FFMPEG_COMMAND` | команды Piper Python и FFmpeg |
| `AUDIO_STORAGE_PATH` | закрытый каталог для MP3; он не выдаётся как static |

JWT access cookie живёт 15 минут, refresh cookie — 7 дней; оба флага HttpOnly. Обновление refresh токена атомарно ротирует хеш сессии. Все изменяющие запросы проходят проверку Origin и CSRF.

## Проверки

GitHub Actions запускает линтер, проверку типов, тесты frontend и backend и сборку при каждом обновлении `main` и в pull request.

Команды из корня проекта:

```sh
pnpm --filter @english-learning/backend run lint
pnpm --filter @english-learning/backend run typecheck
pnpm --filter @english-learning/backend run test -- --runInBand
pnpm --filter @english-learning/frontend run lint
pnpm --filter @english-learning/frontend run typecheck
pnpm --filter @english-learning/frontend run test -- --run
pnpm --filter @english-learning/backend run build
pnpm --filter @english-learning/frontend run build
docker compose config
```

Backend e2e требует отдельную тестовую БД с миграциями. `test:e2e` использует только `DATABASE_URL_TEST`, отказывается запускаться без него и проверяет сегмент `test` в имени БД; он никогда не берёт `DATABASE_URL` как запасной адрес:

```sh
docker compose --profile test up -d postgres-test
DATABASE_URL='postgresql://cards:cards@localhost:5433/english_learning_test?schema=public' \
  pnpm --filter @english-learning/backend run db:migrate
DATABASE_URL_TEST='postgresql://cards:cards@localhost:5433/english_learning_test?schema=public' \
  pnpm --filter @english-learning/backend run test:e2e
```

Для Playwright запустите backend с `NODE_ENV=test`, `TTS_PROVIDER=mock` и `DATABASE_URL` на отдельную тестовую БД, затем:

```sh
pnpm --filter @english-learning/frontend run test:e2e:install
API_PROXY_TARGET=http://127.0.0.1:3001 pnpm --filter @english-learning/frontend run test:e2e
```

Compose поднимает для браузерных тестов отдельные `postgres-test` и `backend-test`; тестовая БД опубликована только на порту 5433, backend — на 3001:

```sh
docker compose --profile test up -d --build postgres-test backend-test
API_PROXY_TARGET=http://127.0.0.1:3001 pnpm --filter @english-learning/frontend run test:e2e
docker compose --profile test down
```

Playwright использует mock MP3; генерация настоящего Piper отдельно проверялась локально на английском предложении. Не используйте production БД для e2e или ручного тестирования.

## Приложение

- `GET /api/health` возвращает только `{ "status": "ok" }`.
- Swagger/OpenAPI: `/api/docs`.
- Регистрируйтесь через интерфейс. Регистрация не входит в сессию автоматически; после создания аккаунта нужно войти.
- Пользовательские данные всегда ограничиваются текущим владельцем. Чужие и отсутствующие ресурсы отвечают одинаковым `404`.
- Новая карточка сохраняется независимо от результата TTS; аудио можно создать или повторить отдельно.
- Все доступные по дневным лимитам повторения и новые слова входят в одну тренировку; дневные лимиты по умолчанию — 10 новых и 100 повторений. Меняйте лимиты и шаги на странице «Настройки обучения». В настройках колоды можно задать лимит для неё или оставить наследование общих значений.
- Первое «Хорошо» новой карточки назначает короткий шаг «<10 минут»; после него карточка переходит к дневному интервалу. Карточка появляется снова только после назначенного интервала. Если готовы несколько карточек с короткими шагами, следующая выбирается случайно. Короткие шаги сохраняются на сервере и продолжаются после перезагрузки.
- История и расписание записываются одной транзакцией. Даты хранятся в UTC; дневные лимиты и графики используют выбранный часовой пояс и начало учебного дня. Изменение зоны или границы применяется после окончания текущего учебного дня.
- Миграция сохраняет историю, dueAt и версии карточек. Карточки без истории становятся новыми, а последняя оценка «Снова» переводит карточку в переучивание. Уже назначенные сроки массово не пересчитываются.
- Ответы API карточек содержат `reviewHints` для всех четырёх оценок (`again`, `hard`, `good`, `easy`). Сервер рассчитывает подсказки тем же планировщиком, который сохраняет расписание; ответ на оценку возвращает обновлённые подсказки. Фронт только отображает полученные строки.
- Хранится только локальное MP3. Для запуска вне контейнера нужен доступный Piper model и FFmpeg.
- Удаление карточек и изменение примера отсоединяют аудиоактив, но автоматический сборщик неиспользуемого общего кэша пока не включён. Файлы остаются доступны только через защищённый endpoint; объём каталога может со временем расти.
- MVP не включает восстановление пароля, подтверждение email, генерацию слов ИИ или обработку фоновой очередью.

## Дерево проекта

```text
backend/          NestJS REST API, Prisma schema/migrations, Jest
frontend/         React/Vite SPA, Vitest, Playwright
docker-compose.yml
docs/             планы и требования
scripts/          инструменты импорта и конвертации карточек
```

## Импорт карточек из XLSX

Скрипт `scripts/import_phrasal_verbs.py` загружает карточки из XLSX в существующую колоду. Подготовьте свою таблицу, создайте колоду в интерфейсе и возьмите её UUID из адреса страницы колоды. Email и пароль можно ввести по запросу. Для запуска без интерактивного ввода задайте `WORDWISE_EMAIL` и `WORDWISE_PASSWORD`.

Сначала запустите предварительный просмотр — без `--apply` скрипт не создаёт карточки:

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id UUID_КОЛОДЫ
```

После проверки сводки выполните запись:

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id UUID_КОЛОДЫ --apply
```

По умолчанию импорт не запускает TTS. Чтобы сразу создать аудио для английских примеров и фразовых глаголов, добавьте нужные флаги:

```sh
python3 scripts/import_phrasal_verbs.py --file cards.xlsx --deck-id UUID_КОЛОДЫ \
  --apply --generate-example-audio --generate-word-audio
```

Флаги можно использовать отдельно. В dry-run скрипт покажет число аудиозаписей к генерации, не запуская TTS. При `--apply` аудио создаётся для карточек из таблицы, если соответствующий звук ещё не готов; уже готовые звуки пропускаются. По ходу генерации выводится прогресс и статус.

При локальной разработке скрипт использует API `http://localhost:3000` и Origin `http://localhost:5173`. Для Docker Compose задайте `--api-url http://localhost:8080 --origin http://localhost:8080` или используйте переменные `WORDWISE_API_URL` и `WORDWISE_ORIGIN`. Заголовки таблицы должны идти в таком порядке: `Идиома`, `Перевод`, `Описание на английском`, `Пример`.

Импорт пропускает карточки, если в колоде уже есть та же нормализованная пара «фразовый глагол + перевод». При ошибке скрипт останавливается и показывает строку XLSX; его можно безопасно запустить повторно, чтобы добавить оставшиеся карточки.
