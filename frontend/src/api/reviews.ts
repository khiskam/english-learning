import { apiRequest } from "./client";

export type Rating = "again" | "hard" | "good" | "easy";
export type ReviewHints = Record<Rating, string>;
export type Schedule = {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  dueAt: string;
};
export type ReviewResult = {
  reviewId: string;
  schedule: Schedule;
  reviewVersion: number;
  reviewHints: ReviewHints;
  session?: unknown;
  overview?: unknown;
};
export type ReviewHistory = {
  id: string;
  rating: Rating;
  reviewedAt: string;
  intervalDays: number;
  easeFactor: number | string;
  reviewVersion: number;
  card: { id: string; word: string; deck: { id: string; name: string } };
};
export const submitReview = (
  cardId: string,
  rating: Rating,
  expectedVersion: number,
  sessionId: string,
) =>
  apiRequest<ReviewResult>(`/cards/${cardId}/reviews`, {
    method: "POST",
    body: JSON.stringify({ rating, expectedVersion, sessionId }),
  });
export const getReviewHistory = (page = 1, pageSize = 20) =>
  apiRequest<{
    items: ReviewHistory[];
    page: number;
    pageSize: number;
    total: number;
  }>(`/reviews/history?page=${page}&pageSize=${pageSize}`);
