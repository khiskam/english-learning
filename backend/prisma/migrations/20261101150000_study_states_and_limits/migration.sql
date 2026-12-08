CREATE TYPE "StudyState" AS ENUM ('new', 'learning', 'review', 'relearning');
CREATE TYPE "QuotaKind" AS ENUM ('new', 'review');

ALTER TABLE "cards"
  ADD COLUMN "studyState" "StudyState" NOT NULL DEFAULT 'new',
  ADD COLUMN "learningStep" INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN "firstStudiedAt" TIMESTAMPTZ(3),
  ADD COLUMN "previousIntervalDays" INTEGER;

WITH latest AS (
  SELECT DISTINCT ON ("cardId") "cardId", rating
  FROM "review_logs"
  ORDER BY "cardId", "reviewedAt" DESC, "reviewVersion" DESC, id DESC
), earliest AS (
  SELECT "cardId", MIN("reviewedAt") AS "firstStudiedAt"
  FROM "review_logs"
  GROUP BY "cardId"
), prior_interval AS (
  SELECT DISTINCT ON ("cardId") "cardId", "intervalDays"
  FROM "review_logs"
  WHERE "intervalDays" > 0
  ORDER BY "cardId", "reviewedAt" DESC, "reviewVersion" DESC, id DESC
)
UPDATE "cards" c
SET "studyState" = CASE
      WHEN latest."cardId" IS NULL THEN 'new'::"StudyState"
      WHEN latest.rating = 'again' THEN 'relearning'::"StudyState"
      ELSE 'review'::"StudyState"
    END,
    "firstStudiedAt" = earliest."firstStudiedAt",
    "previousIntervalDays" = CASE
      WHEN latest.rating = 'again' THEN prior_interval."intervalDays"
      ELSE NULL
    END
FROM (SELECT c0.id, latest."cardId", latest.rating
      FROM "cards" c0 LEFT JOIN latest ON latest."cardId" = c0.id) latest
LEFT JOIN earliest ON earliest."cardId" = latest.id
LEFT JOIN prior_interval ON prior_interval."cardId" = latest.id
WHERE c.id = latest.id;

DROP INDEX "cards_deckId_dueAt_id_idx";
CREATE INDEX "cards_deckId_studyState_dueAt_id_idx" ON "cards"("deckId", "studyState", "dueAt", id);
CREATE INDEX "cards_studyState_dueAt_id_idx" ON "cards"("studyState", "dueAt", id);

ALTER TABLE "review_logs"
  ADD COLUMN "beforeState" "StudyState",
  ADD COLUMN "afterState" "StudyState";

CREATE TABLE "study_settings" (
  id UUID NOT NULL,
  "userId" UUID NOT NULL,
  "newCardsPerDay" INTEGER NOT NULL DEFAULT 10,
  "reviewsPerDay" INTEGER NOT NULL DEFAULT 100,
  "sessionSize" INTEGER NOT NULL DEFAULT 20,
  "learningSteps" JSONB NOT NULL DEFAULT '[1,10]',
  "relearningSteps" JSONB NOT NULL DEFAULT '[10]',
  "graduatingIntervalDays" INTEGER NOT NULL DEFAULT 1,
  "easyIntervalDays" INTEGER NOT NULL DEFAULT 4,
  "newOrder" VARCHAR(20) NOT NULL DEFAULT 'added',
  "newAfterReviewLimit" BOOLEAN NOT NULL DEFAULT false,
  timezone VARCHAR(100) NOT NULL DEFAULT 'UTC',
  "dayStartHour" INTEGER NOT NULL DEFAULT 4,
  "pendingTimezone" VARCHAR(100),
  "pendingDayStartHour" INTEGER,
  "pendingEffectiveAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "study_settings_pkey" PRIMARY KEY (id)
);
CREATE UNIQUE INDEX "study_settings_userId_key" ON "study_settings"("userId");
ALTER TABLE "study_settings" ADD CONSTRAINT "study_settings_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"(id) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "deck_study_settings" (
  id UUID NOT NULL,
  "deckId" UUID NOT NULL,
  "newCardsPerDay" INTEGER,
  "reviewsPerDay" INTEGER,
  "sessionSize" INTEGER,
  "learningSteps" JSONB,
  "relearningSteps" JSONB,
  "graduatingIntervalDays" INTEGER,
  "easyIntervalDays" INTEGER,
  "newOrder" VARCHAR(20),
  "newAfterReviewLimit" BOOLEAN,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "deck_study_settings_pkey" PRIMARY KEY (id)
);
CREATE UNIQUE INDEX "deck_study_settings_deckId_key" ON "deck_study_settings"("deckId");
ALTER TABLE "deck_study_settings" ADD CONSTRAINT "deck_study_settings_deckId_fkey"
  FOREIGN KEY ("deckId") REFERENCES "decks"(id) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "study_day_usages" (
  id UUID NOT NULL,
  "userId" UUID NOT NULL,
  "deckId" UUID,
  "dayKey" VARCHAR(10) NOT NULL,
  "scopeKey" VARCHAR(40) NOT NULL DEFAULT 'all',
  timezone VARCHAR(100) NOT NULL,
  "startsAt" TIMESTAMPTZ(3) NOT NULL,
  "endsAt" TIMESTAMPTZ(3) NOT NULL,
  "newCount" INTEGER NOT NULL DEFAULT 0,
  "reviewCount" INTEGER NOT NULL DEFAULT 0,
  "bootstrappedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "study_day_usages_pkey" PRIMARY KEY (id)
);
CREATE UNIQUE INDEX "study_day_usages_userId_dayKey_scopeKey_key" ON "study_day_usages"("userId", "dayKey", "scopeKey");
CREATE INDEX "study_day_usages_userId_dayKey_idx" ON "study_day_usages"("userId", "dayKey");
ALTER TABLE "study_day_usages" ADD CONSTRAINT "study_day_usages_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "study_day_usages" ADD CONSTRAINT "study_day_usages_deckId_fkey"
  FOREIGN KEY ("deckId") REFERENCES "decks"(id) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "study_day_cards" (
  id UUID NOT NULL,
  "userId" UUID NOT NULL,
  "dayKey" VARCHAR(10) NOT NULL,
  "cardId" UUID NOT NULL,
  "quotaKind" "QuotaKind" NOT NULL,
  "deckId" UUID,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "study_day_cards_pkey" PRIMARY KEY (id)
);
CREATE UNIQUE INDEX "study_day_cards_userId_dayKey_cardId_key" ON "study_day_cards"("userId", "dayKey", "cardId");
CREATE INDEX "study_day_cards_userId_dayKey_quotaKind_idx" ON "study_day_cards"("userId", "dayKey", "quotaKind");
ALTER TABLE "study_day_cards" ADD CONSTRAINT "study_day_cards_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"(id) ON DELETE CASCADE ON UPDATE CASCADE;

CREATE TABLE "study_sessions" (
  id UUID NOT NULL,
  "userId" UUID NOT NULL,
  "deckId" UUID,
  "dayKey" VARCHAR(10) NOT NULL,
  "targetCount" INTEGER NOT NULL,
  "answerCount" INTEGER NOT NULL DEFAULT 0,
  "finishedAt" TIMESTAMPTZ(3),
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "study_sessions_pkey" PRIMARY KEY (id)
);
CREATE INDEX "study_sessions_userId_finishedAt_createdAt_idx" ON "study_sessions"("userId", "finishedAt", "createdAt");
CREATE UNIQUE INDEX "study_sessions_one_active_per_user_idx" ON "study_sessions"("userId") WHERE "finishedAt" IS NULL;
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "users"(id) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "study_sessions" ADD CONSTRAINT "study_sessions_deckId_fkey"
  FOREIGN KEY ("deckId") REFERENCES "decks"(id) ON DELETE SET NULL ON UPDATE CASCADE;

CREATE TABLE "study_session_items" (
  id UUID NOT NULL,
  "sessionId" UUID NOT NULL,
  "cardId" UUID NOT NULL,
  position INTEGER NOT NULL,
  "processedAt" TIMESTAMPTZ(3),
  "answerCount" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "study_session_items_pkey" PRIMARY KEY (id)
);
CREATE UNIQUE INDEX "study_session_items_sessionId_cardId_key" ON "study_session_items"("sessionId", "cardId");
CREATE UNIQUE INDEX "study_session_items_sessionId_position_key" ON "study_session_items"("sessionId", position);
CREATE INDEX "study_session_items_cardId_idx" ON "study_session_items"("cardId");
ALTER TABLE "study_session_items" ADD CONSTRAINT "study_session_items_sessionId_fkey"
  FOREIGN KEY ("sessionId") REFERENCES "study_sessions"(id) ON DELETE CASCADE ON UPDATE CASCADE;
