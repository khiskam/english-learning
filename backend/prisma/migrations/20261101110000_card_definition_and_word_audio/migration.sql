ALTER TABLE "cards" ADD COLUMN "definition" VARCHAR(1000);

UPDATE "cards"
SET
    "audioRevision" = "audioRevision" + 1,
    "audioStatus" = 'pending',
    "audioAssetId" = NULL,
    "audioGenerationStartedAt" = TIMESTAMPTZ '1970-01-01 00:00:00+00';
