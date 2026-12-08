# Study Card Audio Autoplay Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Automatically play ready word audio when a study card appears and ready example audio when its answer is revealed.

**Architecture:** Extend the existing `AudioPlayer` with an opt-in autoplay behavior that calls the audio element's `play()` when its source or readiness changes and pauses the prior autoplay on cleanup. Enable it for the word and example players in `StudyCard` according to the card's reveal state; a rejected autoplay promise must leave manual controls usable.

**Tech Stack:** React 19, TypeScript, HTML audio.

**Spec:** `docs/superpowers/specs/2026-11-01-study-card-audio-autoplay-design.md`

## Global Constraints

- Change only the study flow; card lists retain manual playback.
- Keep existing audio controls available if autoplay is blocked.
- Only ready audio files can autoplay; do not generate audio automatically.
- Do not add or run tests unless the user asks.

## Review Focus

- Browser rejects `HTMLMediaElement.play()`; the study flow and manual controls remain usable.
- Audio is pending or failed; no playback or generation is initiated automatically.
- The card changes or answer is revealed; only the corresponding word/example audio starts.

---

### Task 1: Autoplay study card audio

**Files:**
- Modify: `frontend/src/components/cards/AudioPlayer.tsx`
- Modify: `frontend/src/components/cards/StudyCard.tsx`

**Interfaces:**
- `AudioPlayer` gains an optional `autoPlay?: boolean` prop, defaulting to `false`.
- `StudyCard` opts in for word audio while the card is unrevealed, and for example audio while the answer is revealed.

- [x] Add an audio element ref and an effect that attempts playback when `autoPlay` is enabled and status is `ready`; catch a rejected `play()` promise without hiding or disabling native controls.
- [x] Pass the described `autoPlay` values from `StudyCard` to its two existing `AudioPlayer` instances.
- [x] Review the diff and TypeScript types without running tests or build commands.
