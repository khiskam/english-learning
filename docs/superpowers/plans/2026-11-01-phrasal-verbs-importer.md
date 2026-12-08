# Phrasal Verb Deck Importer Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add a safe, rerunnable CLI that imports the translated phrasal-verb workbook into an existing Wordwise deck through its authenticated REST API.

**Architecture:** A standard-library Python script reads the workbook's first sheet from XLSX ZIP/XML, validates and normalizes the four columns, then authenticates with the existing CSRF/cookie flow. It verifies deck access, paginates current cards, previews missing word/translation pairs by default, and only posts new cards with `--apply`.

**Tech Stack:** Python 3.11+, standard library (`zipfile`, `xml.etree`, `urllib`, `http.cookiejar`, `argparse`, `unittest`); existing Wordwise REST API.

**Spec:** `docs/superpowers/specs/2026-11-01-phrasal-verbs-importer-design.md`

## Global Constraints

- Use no third-party Python dependencies.
- Do not connect directly to PostgreSQL.
- Never write unless `--apply` is present.
- Never update or delete existing cards.
- Never generate TTS unless its explicit flag is provided.
- In dry-run, report planned audio work without invoking TTS.
- Use the app API so deck ownership and CSRF checks remain active.
- Default workbook: `outputs/translated-phrasal-verbs/English_Phrasal_Verbs_EN-RU.xlsx`.
- Default deck ID: `4ab88ce1-55bb-433f-a10b-3a96821ab338`.
- Default API URL: `http://localhost:3000`; default Origin: `http://localhost:5173`.
- Environment overrides: `WORDWISE_API_URL`, `WORDWISE_ORIGIN`, `WORDWISE_EMAIL`, `WORDWISE_PASSWORD`.

## Review Focus

- Missing or reordered headers must fail clearly before API writes; test workbook header mapping and required fields.
- Blank, whitespace-only, and duplicate rows must not become cards; test normalization and row validation.
- A deck not visible to the logged-in user must abort before writes; test the API client against a local HTTP server.
- Existing cards and repeated source rows must be skipped by normalized `word` + `translation`; test idempotency.
- Network/API errors partway through import must report the failing row and stop; test non-success responses and confirm no further POSTs.

---

### Task 1: Workbook reader and row validation

**Files:**
- Create: `scripts/import_phrasal_verbs.py`
- Create: `scripts/test_import_phrasal_verbs.py`

**Interfaces:**
- Produce `read_workbook(path: Path) -> list[dict[str, str]]` returning API-shaped fields `word`, `translation`, `definition`, `exampleEn`.
- Produce `normalize_key(word: str, translation: str) -> tuple[str, str]` using trimmed, collapsed whitespace and casefolding. `read_workbook` includes private `_source_row` metadata for accurate diagnostics; API payloads must exclude it.

- [ ] Write `unittest` cases for XLSX header order mapping, blank required cells, malformed ZIP/XML, whitespace normalization, and repeated source rows.
- [ ] Run `python3 -m unittest scripts.test_import_phrasal_verbs -v`; confirm expected failures because the importer functions do not exist.
- [ ] Implement first-sheet shared-string and inline-string reading with Python's `zipfile` and XML standard library; validate nonempty word/translation/example and API length limits before returning records.
- [ ] Run the targeted unit tests and confirm they pass.

### Task 2: Authenticated, idempotent API import and CLI

**Files:**
- Modify: `scripts/import_phrasal_verbs.py`
- Modify: `scripts/test_import_phrasal_verbs.py`
- Modify: `README.md`

**Interfaces:**
- Produce `WordwiseApi(base_url: str, origin: str)` with `login(email: str, password: str)`, `get_deck(deck_id: str)`, `list_cards(deck_id: str)`, and `create_card(card: dict[str, str])`.
- CLI options: `--file`, `--deck-id`, `--api-url`, `--origin`, `--apply`, `--generate-example-audio`, and `--generate-word-audio`; API URL and Origin default to local development values and can be overridden with `WORDWISE_API_URL` / `WORDWISE_ORIGIN`; credentials use `WORDWISE_EMAIL` / `WORDWISE_PASSWORD` or interactive prompts.

- [ ] Add local-server tests for CSRF cookie/token, login cookies, deck verification, pageSize=100 pagination, dry-run (zero POSTs), `--apply`, existing-card skips, API failure stopping further writes, and TTS selection/status reporting.
- [ ] Run the targeted tests and confirm expected failures before implementing the API client and CLI.
- [ ] Implement API requests with `urllib`, a shared cookie jar, the configured Origin and CSRF header; validate deck access and fetch all existing cards before considering writes.
- [ ] Make dry-run the default, show counts for source/existing/new rows, and post new cards sequentially only with `--apply`; include source row numbers in validation/API errors.
- [ ] Add README usage examples for dry-run and apply, environment variables, and local API/origin settings.
- [ ] Run `python3 -m unittest scripts.test_import_phrasal_verbs -v` and inspect `--help`; do not run the importer against the live deck.
