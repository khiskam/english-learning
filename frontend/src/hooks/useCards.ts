import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createCard, deleteCard, getCards, updateCard } from "../api/cards";
import type { CardInput } from "../api/cards";

export function useCards(deckId: string, page: number, search: string) {
  const client = useQueryClient();
  const invalidate = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: ["cards"] }),
      client.invalidateQueries({ queryKey: ["decks"] }),
      client.invalidateQueries({ queryKey: ["statistics"] }),
    ]);
  return {
    query: useQuery({
      queryKey: ["cards", deckId, page, search],
      queryFn: () => getCards({ deckId, page, pageSize: 20, search }),
      placeholderData: (previousData, previousQuery) => {
        const [key, previousDeckId, , previousSearch] =
          previousQuery?.queryKey ?? [];
        return key === "cards" &&
          previousDeckId === deckId &&
          previousSearch === search
          ? previousData
          : undefined;
      },
      enabled: Boolean(deckId),
    }),
    create: useMutation({ mutationFn: createCard, onSuccess: invalidate }),
    update: useMutation({
      mutationFn: ({
        id,
        input,
      }: {
        id: string;
        input: Partial<Omit<CardInput, "deckId">>;
      }) => updateCard(id, input),
      onSuccess: invalidate,
    }),
    remove: useMutation({ mutationFn: deleteCard, onSuccess: invalidate }),
  };
}
