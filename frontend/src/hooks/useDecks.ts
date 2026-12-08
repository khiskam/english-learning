import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  createDeck,
  deleteDeck,
  getDeck,
  getDecks,
  updateDeck,
} from "../api/decks";
import type { DeckInput } from "../api/decks";

export function useDecks() {
  const client = useQueryClient();
  const invalidate = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["decks"] }),
      client.invalidateQueries({ queryKey: ["statistics"] }),
    ]);
  return {
    query: useQuery({ queryKey: ["decks"], queryFn: getDecks }),
    create: useMutation({ mutationFn: createDeck, onSuccess: invalidate }),
    update: useMutation({
      mutationFn: ({ id, input }: { id: string; input: DeckInput }) =>
        updateDeck(id, input),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: deleteDeck, onSuccess: invalidate }),
  };
}

export function useDeck(id: string) {
  return useQuery({
    queryKey: ["decks", id],
    queryFn: () => getDeck(id),
    enabled: Boolean(id),
  });
}
