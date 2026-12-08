import { apiRequest } from "./client";

export type StatisticsSummary = {
  deckCount: number;
  cardCount: number;
  newCardCount: number;
  newBacklog: number;
  newAvailableToday: number;
  reviewAvailableToday: number;
  learningDueNow: number;
  learningPending: number;
  reviewsOverLimit: number;
  timezone: string;
  studyDay: { startsAt: string; endsAt: string };
  reviewsToday: number;
  reviewsLast7Days: number;
  successRatePercent: number;
};
export type ActivityDay = {
  date: string;
  reviewCount: number;
  successfulReviewCount: number;
};
export type ActivityResponse = {
  items: ActivityDay[];
  timezone: string;
  dayStartHour: number;
  studyDay: { startsAt: string; endsAt: string };
};
export const getStatistics = () => apiRequest<StatisticsSummary>("/statistics");
export const getActivity = (days = 30) =>
  apiRequest<ActivityResponse>(`/statistics/activity?days=${days}`);
