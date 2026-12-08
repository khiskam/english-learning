FROM node:24-bookworm-slim AS build
WORKDIR /app
ENV DATABASE_URL=postgresql://cards:cards@localhost:5432/english_learning
RUN corepack enable
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN pnpm install --frozen-lockfile --filter @english-learning/backend...
COPY backend ./backend
RUN pnpm --filter @english-learning/backend run db:generate \
    && pnpm --filter @english-learning/backend run build

FROM node:24-bookworm-slim AS runtime
ENV NODE_ENV=production
WORKDIR /app
RUN corepack enable \
    && apt-get update \
    && apt-get install -y --no-install-recommends ffmpeg python3 python3-venv ca-certificates \
    && python3 -m venv /opt/piper-venv \
    && /opt/piper-venv/bin/pip install --no-cache-dir piper-tts \
    && mkdir -p /opt/piper-voices /var/lib/english-cards/audio \
    && /opt/piper-venv/bin/python -m piper.download_voices --data-dir /opt/piper-voices en_US-lessac-medium \
    && apt-get purge -y --auto-remove python3-venv \
    && rm -rf /var/lib/apt/lists/*
COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY backend/package.json backend/package.json
COPY frontend/package.json frontend/package.json
RUN pnpm install --prod --frozen-lockfile --filter @english-learning/backend...
COPY --from=build /app/backend/dist backend/dist
COPY --from=build /app/backend/prisma backend/prisma
COPY --from=build /app/backend/prisma.config.ts backend/prisma.config.ts
ENV PIPER_COMMAND=/opt/piper-venv/bin/python \
    PIPER_MODEL=en_US-lessac-medium \
    PIPER_DATA_DIR=/opt/piper-voices \
    FFMPEG_COMMAND=ffmpeg \
    AUDIO_STORAGE_PATH=/var/lib/english-cards/audio
EXPOSE 3000
CMD ["sh", "-c", "pnpm --filter @english-learning/backend run db:migrate && pnpm --filter @english-learning/backend run start:prod"]
