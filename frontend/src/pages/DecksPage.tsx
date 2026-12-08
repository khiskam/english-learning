import { useState } from "react";
import { Plus } from "lucide-react";
import { useDecks } from "../hooks/useDecks";
import type { Deck, DeckInput } from "../api/decks";
import { DeckForm } from "../components/decks/DeckForm";
import { DeckList } from "../components/decks/DeckList";
import { DeckListSkeleton } from "../components/decks/DeckListSkeleton";
import { ApiError } from "../api/client";
import { Button } from "../components/ui/button";
import { ConfirmationDialog } from "../components/ui/confirmation-dialog";

export function DecksPage() {
  const decks = useDecks();
  const [editing, setEditing] = useState<Deck | "new" | null>(null);
  const [removing, setRemoving] = useState<Deck | null>(null);
  const save = (input: DeckInput) => {
    if (editing && editing !== "new")
      decks.update.mutate(
        { id: editing.id, input },
        { onSuccess: () => setEditing(null) },
      );
    else decks.create.mutate(input, { onSuccess: () => setEditing(null) });
  };
  const remove = (deck: Deck) => setRemoving(deck);
  const error =
    decks.query.error ??
    decks.create.error ??
    decks.update.error ??
    decks.remove.error;
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <header className="mb-8 flex items-center justify-between gap-5 max-sm:flex-col max-sm:items-start">
        <div>
          <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
            ВАШ СЛОВАРЬ
          </p>
          <h1 className="m-0 text-3xl tracking-tight text-forest-800 max-sm:text-2xl">
            Мои колоды
          </h1>
          <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
            Слова, разложенные по темам и целям.
          </p>
        </div>
        <Button onClick={() => setEditing("new")}>
          <Plus size={16} />
          Создать колоду
        </Button>
      </header>
      {decks.query.isPending ? (
        <DeckListSkeleton />
      ) : error ? (
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {error instanceof ApiError
            ? error.message
            : "Не удалось загрузить колоды."}
        </p>
      ) : (
        <DeckList
          decks={decks.query.data ?? []}
          onEdit={setEditing}
          onDelete={remove}
        />
      )}
      {editing && (
        <DeckForm
          deck={editing === "new" ? undefined : editing}
          pending={decks.create.isPending || decks.update.isPending}
          onSave={save}
          onCancel={() => setEditing(null)}
        />
      )}
      <ConfirmationDialog
        open={removing !== null}
        title="Удалить колоду?"
        description={
          removing
            ? `Колода «${removing.name}» и все её карточки будут удалены. Это действие нельзя отменить.`
            : ""
        }
        pending={decks.remove.isPending}
        onOpenChange={(open) => !open && setRemoving(null)}
        onConfirm={() => {
          if (removing) {
            decks.remove.mutate(removing.id, {
              onSettled: () => setRemoving(null),
            });
          }
        }}
      />
    </section>
  );
}
