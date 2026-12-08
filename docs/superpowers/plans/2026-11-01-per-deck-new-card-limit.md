# Per-deck new-card limit implementation plan

> **For agentic workers:** Implement natively in this session; use a failing test before each production change.

**Goal:** The daily limit of new cards applies independently to each deck, including when studying all decks together.

**Architecture:** General study settings provide the default limit for each deck; a deck override replaces that deck's limit. Existing review limits and study-day boundaries stay as they are. Queue summaries add the remaining new-card capacity of eligible decks, and queue selection enforces each deck's capacity.

**Tech Stack:** NestJS, Prisma, Jest, React, Vitest.

**Spec:** User chose “Отдельно для каждой колоды” after the Collocations counter showed zero despite 200 untouched cards.

## Tasks

1. Add a queue regression test: with 10 new Phrasal Verbs studied and 200 untouched Collocations, the latter has 10 new cards available; the all-deck summary also has 10. Make it pass with per-deck capacity in `StudyQueueService.getOverview`.
2. Add a queue-selection test: an all-deck approach draws new cards only from decks with remaining capacity. Make it pass in `StudyQueueService.selectCards` for both added and random ordering.
3. Add a review-submission test: the first new card in Collocations is accepted even if another deck used its 10-card limit. Keep the per-deck cap enforced and leave review limits unchanged.
4. Clarify the settings copy that the new-card limit applies to each deck. Run tests, typecheck, lint, build, then deploy and verify the current Collocations count in the running app.
