# Study Translation Spoiler Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Hide each card's translation in review until the learner explicitly reveals it.

**Architecture:** Keep translation visibility local to `StudyCard`; preserve the existing answer reveal flow for definition and examples. Reset translation visibility whenever the card ID changes.

**Tech Stack:** React, TypeScript, Tailwind CSS, lucide-react.

**Spec:** [2026-11-01-study-translation-spoiler-design.md](../specs/2026-11-01-study-translation-spoiler-design.md)

## Global Constraints

- Apply only to study/review cards; leave deck lists and card editing unchanged.
- Keep translation hidden until the explicit «Показать перевод» action.
- A newly selected card starts with its translation hidden.

## Review Focus

- Advancing to another card after revealing a translation must hide the next translation.
- The translation should remain hidden until the card answer has been revealed and the learner presses the dedicated control.
- A card with no definition must still render its translation reveal control after answer reveal.

---

### Task 1: Add translation spoiler to the study card

**Files:**
- Modify: `frontend/src/components/cards/StudyCard.tsx`

**Interfaces:**
- Consumes the existing `card` and `revealed` props.
- Keeps the existing public component props unchanged; adds local `translationRevealed` state.

- [ ] Add local visibility state in `StudyCard` and reset it when `card.id` changes.
- [ ] Render the translation behind an accessible «Показать перевод» button when the answer is revealed; keep the rest of the answer visible.
- [ ] Confirm the translation remains hidden initially, appears after its button is activated, and is hidden again when the card changes.
