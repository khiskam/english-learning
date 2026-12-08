ALTER TABLE "cards"
    ADD COLUMN "wordAudioStatus" "AudioStatus" NOT NULL DEFAULT 'pending',
    ADD COLUMN "wordAudioRevision" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "wordAudioGenerationStartedAt" TIMESTAMPTZ(3),
    ADD COLUMN "wordAudioAssetId" UUID;

CREATE INDEX "cards_wordAudioAssetId_idx" ON "cards"("wordAudioAssetId");

ALTER TABLE "cards"
    ADD CONSTRAINT "cards_wordAudioAssetId_fkey"
    FOREIGN KEY ("wordAudioAssetId") REFERENCES "audio_assets"("id")
    ON DELETE SET NULL ON UPDATE CASCADE;

UPDATE "cards"
SET
    "audioStatus" = 'pending',
    "audioRevision" = "audioRevision" + 1,
    "audioAssetId" = NULL,
    "audioGenerationStartedAt" = TIMESTAMPTZ '1970-01-01 00:00:00+00',
    "wordAudioStatus" = 'pending',
    "wordAudioRevision" = "wordAudioRevision" + 1,
    "wordAudioAssetId" = NULL,
    "wordAudioGenerationStartedAt" = TIMESTAMPTZ '1970-01-01 00:00:00+00';
