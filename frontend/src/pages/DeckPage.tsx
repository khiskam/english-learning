import { useState } from "react";
import { useDebounce } from "ahooks";
import { ArrowLeft, Pencil, Plus, Search } from "lucide-react";
import { Link, useParams } from "react-router-dom";
import type { Card, CardInput } from "../api/cards";
import type { DeckInput } from "../api/decks";
import { ApiError } from "../api/client";
import { CardForm } from "../components/cards/CardForm";
import { CardList } from "../components/cards/CardList";
import { CardListSkeleton } from "../components/cards/CardListSkeleton";
import { DeckForm } from "../components/decks/DeckForm";
import { useCards } from "../hooks/useCards";
import { useDeck, useDecks } from "../hooks/useDecks";
import { useCardAudio } from "../hooks/useCardAudio";
import { Button } from "../components/ui/button";
import { Input } from "../components/ui/input";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";
import { DeckStudySettings } from "../components/decks/DeckStudySettings";
import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "../components/ui/pagination";

export function DeckPage() {
  const { deckId = "" } = useParams();
  const deck = useDeck(deckId);
  const decks = useDecks();
  const audio = useCardAudio();
  const [editingCard, setEditingCard] = useState<Card | "new" | null>(null);
  const [removingCard, setRemovingCard] = useState<Card | null>(null);
  const [editingDeck, setEditingDeck] = useState(false);
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebounce(search, { wait: 300 });
  const [page, setPage] = useState(1);
  const cardQuery = useCards(deckId, page, debouncedSearch);
  const saveCard = (input: Omit<CardInput, "deckId">) => {
    if (editingCard && editingCard !== "new") {
      const wordAudioChanged = editingCard.word !== input.word;
      const exampleAudioChanged = editingCard.exampleEn !== input.exampleEn;
      cardQuery.update.mutate(
        { id: editingCard.id, input },
        {
          onSuccess: (saved) => {
            setEditingCard(null);
            if (wordAudioChanged)
              audio.generate.mutate({ cardId: saved.id, part: "word" });
            if (exampleAudioChanged)
              audio.generate.mutate({ cardId: saved.id, part: "example" });
          },
        },
      );
    } else {
      cardQuery.create.mutate(
        { deckId, ...input },
        {
          onSuccess: (saved) => {
            setEditingCard(null);
            audio.generate.mutate({ cardId: saved.id, part: "word" });
            audio.generate.mutate({ cardId: saved.id, part: "example" });
          },
        },
      );
    }
  };
  const saveDeck = (input: DeckInput) =>
    decks.update.mutate(
      { id: deckId, input },
      { onSuccess: () => setEditingDeck(false) },
    );
  const removeCard = (card: Card) => setRemovingCard(card);
  const pages = Math.max(1, Math.ceil((cardQuery.query.data?.total ?? 0) / 20));
  const error =
    deck.error ??
    cardQuery.query.error ??
    cardQuery.create.error ??
    cardQuery.update.error ??
    cardQuery.remove.error ??
    decks.update.error;
  if (deck.isPending)
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p className="text-sm text-sage-500" role="status">
          Загружаем колоду…
        </p>
      </section>
    );
  if (deck.isError)
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <Link
          to="/decks"
          className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-sage-500 hover:text-forest-600"
        >
          <ArrowLeft size={15} />К колодам
        </Link>
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {deck.error instanceof ApiError
            ? deck.error.message
            : "Не удалось загрузить колоду."}
        </p>
      </section>
    );
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <Link
        to="/decks"
        className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-sage-500 hover:text-forest-600"
      >
        <ArrowLeft size={15} />
        Все колоды
      </Link>
      <header className="mb-8 flex items-center justify-between gap-5 max-sm:flex-col max-sm:items-start mb-6 max-sm:items-stretch">
        <div>
          <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
            КОЛОДА
          </p>
          <h1 className="m-0 text-3xl tracking-tight text-forest-800 max-sm:text-2xl">
            {deck.data.name}
          </h1>
          <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
            {deck.data.description ||
              "Добавляйте слова и сохраняйте полезные примеры."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2 max-sm:justify-start">
          <Button asChild variant="secondary">
            <Link to={`/study?deckId=${deckId}`}>Начать повторение</Link>
          </Button>
          <Button variant="secondary" onClick={() => setEditingDeck(true)}>
            <Pencil size={15} />
            Изменить
          </Button>
          <Button onClick={() => setEditingCard("new")}>
            <Plus size={16} />
            Добавить карточку
          </Button>
        </div>
      </header>
      <DeckStudySettings deckId={deckId} />
      <div className="mb-3 flex items-center justify-between gap-3 max-sm:items-start max-sm:flex-col">
        <div className="text-xs text-sage-500">
          {cardQuery.query.data?.total ?? deck.data.cardCount} карточек
        </div>
        <label className="flex min-h-9 w-full max-w-64 items-center gap-2 rounded-lg border border-sage-100 bg-white px-2 text-sage-400 focus-within:border-forest-500 max-sm:w-full">
          <Search className="shrink-0" size={15} />
          <span className="sr-only">Поиск по словам</span>
          <Input
            className="h-8 min-h-0 w-full border-0 bg-transparent p-0 text-xs text-forest-800 caret-forest-800 [caret-animation:manual] placeholder:text-sage-300 focus-visible:border-0 focus-visible:outline-none focus-visible:ring-0"
            value={search}
            onChange={(event) => {
              setSearch(event.target.value);
              setPage(1);
            }}
            placeholder="Найти слово…"
          />
        </label>
      </div>
      {audio.generate.error && (
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          Не удалось создать аудио. Карточка сохранена — попробуйте повторить.
        </p>
      )}
      {cardQuery.query.isPending ? (
        <CardListSkeleton />
      ) : error ? (
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {error instanceof ApiError
            ? error.message
            : "Не удалось загрузить карточки."}
        </p>
      ) : (
        <CardList
          cards={cardQuery.query.data?.items ?? []}
          onEdit={setEditingCard}
          onDelete={removeCard}
          onGenerate={(card, part) =>
            audio.generate.mutateAsync({ cardId: card.id, part })
          }
          generatingId={
            audio.generate.isPending
              ? audio.generate.variables?.cardId
              : undefined
          }
          generatingPart={
            audio.generate.isPending
              ? audio.generate.variables?.part
              : undefined
          }
        />
      )}
      {pages > 1 && (
        <Pagination className="mt-5">
          <PaginationContent>
            <PaginationItem>
              <PaginationPrevious
                disabled={page <= 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              />
            </PaginationItem>
            {getPaginationItems(page, pages).map((item, index) => (
              <PaginationItem key={`${item}-${index}`}>
                {item === "ellipsis" ? (
                  <PaginationEllipsis />
                ) : (
                  <PaginationLink
                    aria-label={`Страница ${item}`}
                    isActive={page === item}
                    onClick={() => setPage(item)}
                  >
                    {item}
                  </PaginationLink>
                )}
              </PaginationItem>
            ))}
            <PaginationItem>
              <PaginationNext
                disabled={page >= pages}
                onClick={() => setPage((value) => Math.min(pages, value + 1))}
              />
            </PaginationItem>
          </PaginationContent>
        </Pagination>
      )}
      {editingCard && (
        <CardForm
          deckId={deckId}
          card={editingCard === "new" ? undefined : editingCard}
          pending={cardQuery.create.isPending || cardQuery.update.isPending}
          onSave={saveCard}
          onCancel={() => setEditingCard(null)}
        />
      )}
      {editingDeck && (
        <DeckForm
          deck={deck.data}
          pending={decks.update.isPending}
          onSave={saveDeck}
          onCancel={() => setEditingDeck(false)}
        />
      )}
      <ConfirmationDialog
        open={removingCard !== null}
        title="Удалить карточку?"
        description={
          removingCard
            ? `Карточка «${removingCard.word}» и история её повторений будут удалены. Это действие нельзя отменить.`
            : ""
        }
        pending={cardQuery.remove.isPending}
        onOpenChange={(open) => !open && setRemovingCard(null)}
        onConfirm={() => {
          if (removingCard) {
            cardQuery.remove.mutate(removingCard.id, {
              onSettled: () => setRemovingCard(null),
            });
          }
        }}
      />
    </section>
  );
}

function getPaginationItems(page: number, pageCount: number) {
  if (pageCount <= 5)
    return Array.from({ length: pageCount }, (_, index) => index + 1);

  const items: (number | "ellipsis")[] = [1];
  const start = Math.max(2, page - 1);
  const end = Math.min(pageCount - 1, page + 1);

  if (start > 2) items.push("ellipsis");
  for (let current = start; current <= end; current += 1) items.push(current);
  if (end < pageCount - 1) items.push("ellipsis");
  items.push(pageCount);

  return items;
}
