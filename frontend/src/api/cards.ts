import { apiRequest } from "./client";
import type { ReviewHints } from "./reviews";

export type AudioStatus = "pending" | "ready" | "failed";
export type AudioPart = "word" | "example";
export type Card = {
  id: string;
  deckId: string;
  word: string;
  definition: string | null;
  translation: string;
  exampleEn: string;
  exampleRu: string | null;
  repetitions: number;
  intervalDays: number;
  easeFactor: number | string;
  dueAt: string;
  reviewVersion: number;
  studyState: "new" | "learning" | "review" | "relearning";
  learningStep: number;
  firstStudiedAt: string | null;
  previousIntervalDays: number | null;
  reviewHints: ReviewHints;
  audioStatus: AudioStatus;
  audioRevision: number;
  wordAudioStatus: AudioStatus;
  wordAudioRevision: number;
  createdAt: string;
  updatedAt: string;
};
export type CardInput = {
  deckId: string;
  word: string;
  definition?: string;
  translation: string;
  exampleEn: string;
  exampleRu?: string;
};
export type CardPage = {
  items: Card[];
  page: number;
  pageSize: number;
  total: number;
};
export const getCards = (params: {
  deckId: string;
  page: number;
  pageSize: number;
  search: string;
}) => {
  const search = new URLSearchParams({
    deckId: params.deckId,
    page: String(params.page),
    pageSize: String(params.pageSize),
  });
  if (params.search.trim()) search.set("search", params.search.trim());
  return apiRequest<CardPage>(`/cards?${search.toString()}`);
};
export const createCard = (input: CardInput) =>
  apiRequest<Card>("/cards", { method: "POST", body: JSON.stringify(input) });
export const updateCard = (
  id: string,
  input: Partial<Omit<CardInput, "deckId">>,
) =>
  apiRequest<Card>(`/cards/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
export const deleteCard = (id: string) =>
  apiRequest<void>(`/cards/${id}`, { method: "DELETE" });
