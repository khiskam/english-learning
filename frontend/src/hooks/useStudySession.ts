import { useEffect, useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { ApiError } from "../api/client";
import {
  finishStudySession,
  getStudySession,
  startStudySession,
} from "../api/study";
import type { StudySession, StudySessionCard } from "../api/study";
import { submitReview } from "../api/reviews";
import type { Rating } from "../api/reviews";

export function useStudySession() {
  const [searchParams] = useSearchParams();
  const deckId = searchParams.get("deckId") ?? undefined;
  const queryClient = useQueryClient();
  const queryKey = ["study", "session", deckId ?? "all"];
  const [selectedAt, setSelectedAt] = useState(() => Date.now());
  const [revealed, setRevealed] = useState(false);
  const [notice, setNotice] = useState<string>();
  const [selection, setSelection] = useState<{
    sessionId: string;
    cardId: string;
    reviewVersion: number;
  }>();
  const queue = useQuery({
    queryKey,
    queryFn: () => startStudySession(deckId),
    staleTime: 0,
    refetchOnWindowFocus: true,
    refetchOnReconnect: true,
    refetchInterval: (query) => {
      if (query.state.data?.finishedAt) return false;
      const due = query.state.data?.overview.nextLearningAt;
      return due ? Math.max(250, new Date(due).getTime() - Date.now()) : false;
    },
  });
  const session = queue.data;
  const cards = useMemo(() => session?.cards ?? [], [session?.cards]);
  const refetch = queue.refetch;
  useEffect(() => {
    setSelectedAt(Date.now());
  }, [queue.dataUpdatedAt]);
  const current = useMemo(() => {
    if (session?.finishedAt) return undefined;
    const eligible = cards.filter((card) => {
      if (card.studyState === "new")
        return (
          card.processedAt === null &&
          (session?.overview.newAvailableToday ?? 0) > 0
        );
      if (new Date(card.dueAt).getTime() > selectedAt) return false;
      return (
        card.studyState !== "review" ||
        (card.processedAt === null &&
          (session?.overview.reviewAvailableToday ?? 0) > 0)
      );
    });
    const selected =
      selection?.sessionId === session?.id
        ? eligible.find(
            (card) =>
              card.id === selection?.cardId &&
              card.reviewVersion === selection.reviewVersion,
          )
        : undefined;
    if (selected) return selected;
    const readyLearning = eligible.filter(
      (card) =>
        card.studyState === "learning" || card.studyState === "relearning",
    );
    if (readyLearning.length)
      return readyLearning[Math.floor(Math.random() * readyLearning.length)];
    return eligible[0];
  }, [
    cards,
    selectedAt,
    session?.finishedAt,
    session?.id,
    session?.overview.newAvailableToday,
    session?.overview.reviewAvailableToday,
    selection,
  ]);
  useEffect(() => {
    if (
      current &&
      session &&
      (selection?.sessionId !== session.id ||
        selection.cardId !== current.id ||
        selection.reviewVersion !== current.reviewVersion)
    ) {
      setSelection({
        sessionId: session.id,
        cardId: current.id,
        reviewVersion: current.reviewVersion,
      });
      setRevealed(false);
    }
  }, [current, session, selection]);
  const position = current
    ? Math.min(
        session?.processedCount ?? 0,
        Math.max(0, (session?.targetCount ?? 1) - 1),
      )
    : (session?.processedCount ?? 0);
  const nearestDueAt = useMemo(() => {
    const due = cards
      .filter(
        (card) =>
          card.processedAt && new Date(card.dueAt).getTime() > selectedAt,
      )
      .map((card) => card.dueAt)
      .sort();
    return due[0] ?? session?.overview.nextLearningAt ?? undefined;
  }, [cards, selectedAt, session?.overview.nextLearningAt]);

  const review = useMutation({
    mutationFn: ({
      card,
      rating,
    }: {
      card: StudySessionCard;
      rating: Rating;
    }) => submitReview(card.id, rating, card.reviewVersion, session!.id),
    onSuccess: async () => {
      setSelectedAt(Date.now());
      setRevealed(false);
      setNotice(undefined);
      await queue.refetch();
      void queryClient.invalidateQueries({ queryKey: ["statistics"] });
      void queryClient.invalidateQueries({ queryKey: ["decks"] });
      void queryClient.invalidateQueries({ queryKey: ["cards"] });
    },
    onError: async (error, variables) => {
      try {
        const latest = await getStudySession(session!.id);
        queryClient.setQueryData<StudySession>(queryKey, latest);
        const latestCard = latest.cards.find(
          (card) => card.id === variables.card.id,
        );
        if (
          latestCard &&
          latestCard.reviewVersion !== variables.card.reviewVersion
        ) {
          setNotice("Ответ уже принят сервером. Занятие обновлено.");
        } else if (error instanceof ApiError && error.status === 409) {
          setNotice(
            error.message ||
              "Состояние карточки изменилось. Занятие обновлено.",
          );
        } else {
          setNotice(
            "Не удалось подтвердить ответ. Состояние занятия обновлено; проверьте карточку перед новой оценкой.",
          );
        }
      } catch {
        setNotice(
          "Не удалось подтвердить ответ. Обновите страницу перед продолжением.",
        );
      }
      setRevealed(false);
    },
  });

  const finish = useMutation({
    mutationFn: (id: string) => finishStudySession(id),
    onSuccess: async (result) => {
      queryClient.setQueryData<StudySession>(queryKey, (old) =>
        old
          ? { ...old, finishedAt: result.finishedAt, overview: result.overview }
          : old,
      );
      void queryClient.invalidateQueries({ queryKey: ["statistics"] });
      void queryClient.invalidateQueries({ queryKey: ["decks"] });
    },
  });
  const nextApproach = useMutation({
    mutationFn: async (id: string) => {
      await finishStudySession(id);
      return startStudySession(deckId);
    },
    onSuccess: (next) => {
      queryClient.setQueryData(queryKey, next);
      setSelectedAt(Date.now());
      setRevealed(false);
      void queryClient.invalidateQueries({ queryKey: ["statistics"] });
      void queryClient.invalidateQueries({ queryKey: ["decks"] });
    },
  });

  useEffect(() => {
    const onVisibility = () => {
      if (document.visibilityState === "visible") {
        setSelectedAt(Date.now());
        void refetch();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [refetch]);

  useEffect(() => {
    const due = session?.overview.nextLearningAt;
    if (!due) return;
    const delay = new Date(due).getTime() - Date.now();
    if (delay <= 0) {
      setSelectedAt(Date.now());
      return;
    }
    const timer = window.setTimeout(() => {
      setSelectedAt(Date.now());
      void refetch();
    }, delay + 10);
    return () => window.clearTimeout(timer);
  }, [session?.overview.nextLearningAt, refetch]);

  return {
    deckId,
    queue,
    session,
    cards,
    current,
    position,
    progress: session?.processedCount ?? 0,
    answerCount: session?.answerCount ?? 0,
    revealed,
    notice,
    nearestDueAt,
    reviewPending: review.isPending,
    finishPending: finish.isPending || nextApproach.isPending,
    hasMoreToday: Boolean(
      session &&
      session.overview.learningDueNow +
        session.overview.reviewAvailableToday +
        session.overview.newAvailableToday >
        0,
    ),
    reveal: () => {
      if (current) {
        setRevealed(true);
        setNotice(undefined);
      }
    },
    rate: (rating: Rating) => {
      if (current && revealed && !review.isPending)
        review.mutate({ card: current, rating });
    },
    finishSession: () => session && finish.mutate(session.id),
    nextApproach: () => session && nextApproach.mutate(session.id),
  };
}
