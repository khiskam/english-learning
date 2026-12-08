import { useMutation, useQueryClient } from "@tanstack/react-query";
import { generateAudio } from "../api/audio";
import type { AudioPart, Card, CardPage } from "../api/cards";

export function useCardAudio() {
  const client = useQueryClient();
  const setAudioState = (
    cardId: string,
    part: AudioPart,
    status: Card["audioStatus"],
    revision?: number,
  ) => {
    const update = (card: Card) =>
      card.id !== cardId
        ? card
        : part === "word"
          ? {
              ...card,
              wordAudioStatus: status,
              wordAudioRevision: revision ?? card.wordAudioRevision,
            }
          : {
              ...card,
              audioStatus: status,
              audioRevision: revision ?? card.audioRevision,
            };
    client.setQueriesData<CardPage>({ queryKey: ["cards"] }, (old) =>
      old
        ? {
            ...old,
            items: old.items.map(update),
          }
        : old,
    );
    client.setQueriesData<Card[]>({ queryKey: ["study", "due"] }, (old) =>
      old?.map(update),
    );
  };
  const generate = useMutation({
    mutationFn: ({ cardId, part }: { cardId: string; part: AudioPart }) =>
      generateAudio(cardId, part),
    onSuccess: (result, { cardId, part }) => {
      setAudioState(cardId, part, result.audioStatus, result.audioRevision);
      void client.invalidateQueries({ queryKey: ["cards"] });
      void client.invalidateQueries({
        queryKey: ["study", "due"],
        refetchType: "none",
      });
    },
    onError: (_error, { cardId, part }) =>
      setAudioState(cardId, part, "failed"),
  });
  return { generate };
}
