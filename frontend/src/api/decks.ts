import { apiRequest } from "./client";

export type Deck = {
  id: string;
  name: string;
  description: string;
  createdAt: string;
  updatedAt: string;
  cardCount: number;
  reviewsToday?: number;
  totalCards?: number;
  newBacklog?: number;
  newAvailableToday?: number;
  reviewAvailableToday?: number;
  learningDueNow?: number;
  learningPending?: number;
  reviewsOverLimit?: number;
};
export type DeckInput = { name: string; description: string };
export const getDecks = () => apiRequest<Deck[]>("/decks");
export const getDeck = (id: string) => apiRequest<Deck>(`/decks/${id}`);
export const createDeck = (input: DeckInput) =>
  apiRequest<Deck>("/decks", { method: "POST", body: JSON.stringify(input) });
export const updateDeck = (id: string, input: DeckInput) =>
  apiRequest<Deck>(`/decks/${id}`, {
    method: "PATCH",
    body: JSON.stringify(input),
  });
export const deleteDeck = (id: string) =>
  apiRequest<void>(`/decks/${id}`, { method: "DELETE" });
