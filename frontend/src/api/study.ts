import { apiRequest } from "./client";
import type { Card } from "./cards";

export type EffectiveStudySettings = {
  newCardsPerDay: number;
  reviewsPerDay: number;
  sessionSize: number;
  learningSteps: number[];
  relearningSteps: number[];
  graduatingIntervalDays: number;
  easyIntervalDays: number;
  newOrder: "added" | "random";
  newAfterReviewLimit: boolean;
  timezone: string;
  dayStartHour: number;
  startsAt?: string;
  endsAt?: string;
  pendingTimezone?: string | null;
  pendingDayStartHour?: number | null;
  pendingEffectiveAt?: string | null;
};

export type StudyOverview = {
  totalCards: number;
  newBacklog: number;
  newAvailableToday: number;
  reviewAvailableToday: number;
  learningDueNow: number;
  learningPending: number;
  reviewsOverLimit: number;
  nextLearningAt: string | null;
  blockedReason: string | null;
  timezone: string;
  studyDay: { key: string; startsAt: string; endsAt: string };
};

export type StudySessionCard = Card & {
  sessionItemId: string;
  processedAt: string | null;
  answerCount: number;
};

export type StudySession = {
  id: string;
  deckId: string | null;
  cards: StudySessionCard[];
  targetCount: number;
  processedCount: number;
  answerCount: number;
  finishedAt: string | null;
  overview: StudyOverview;
};

export const getStudyOverview = (deckId?: string) => {
  const query = deckId ? `?deckId=${encodeURIComponent(deckId)}` : "";
  return apiRequest<StudyOverview>(`/study/overview${query}`);
};

export const startStudySession = (deckId?: string) =>
  apiRequest<StudySession>("/study/sessions", {
    method: "POST",
    body: JSON.stringify(deckId ? { deckId } : {}),
  });

export const getStudySession = (id: string) =>
  apiRequest<StudySession>(`/study/sessions/${id}`);

export const finishStudySession = (id: string) =>
  apiRequest<{ id: string; finishedAt: string; overview: StudyOverview }>(
    `/study/sessions/${id}/finish`,
    { method: "POST" },
  );

export const getStudySettings = () =>
  apiRequest<EffectiveStudySettings>("/study/settings");

export const updateStudySettings = (input: Partial<EffectiveStudySettings>) =>
  apiRequest<EffectiveStudySettings>("/study/settings", {
    method: "PATCH",
    body: JSON.stringify(input),
  });

export const getDeckStudySettings = (deckId: string) =>
  apiRequest<EffectiveStudySettings>(`/decks/${deckId}/study-settings`);

export const updateDeckStudySettings = (
  deckId: string,
  input: Record<string, number | number[] | string | boolean | null>,
) =>
  apiRequest<EffectiveStudySettings>(`/decks/${deckId}/study-settings`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
