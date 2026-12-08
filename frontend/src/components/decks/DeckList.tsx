import { BookOpen, Pencil, Trash2 } from "lucide-react";
import { Link } from "react-router-dom";
import type { Deck } from "../../api/decks";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

export function DeckList({
  decks,
  onEdit,
  onDelete,
}: {
  decks: Deck[];
  onEdit: (deck: Deck) => void;
  onDelete: (deck: Deck) => void;
}) {
  if (!decks.length)
    return (
      <Card className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
        <span className="mb-3 grid size-11 place-items-center rounded-xl bg-sage-50 text-forest-500">
          <BookOpen size={22} />
        </span>
        <h3 className="mb-1 text-sm text-forest-800">Создайте первую колоду</h3>
        <p className="mb-3 max-w-xs text-xs leading-relaxed text-sage-400">
          Разделите новые слова по темам, чтобы учиться было проще.
        </p>
      </Card>
    );
  return (
    <div className="grid grid-cols-3 gap-4 max-md:grid-cols-2 max-sm:grid-cols-1">
      {decks.map((deck) => (
        <Card
          asChild
          className="min-h-48 p-4 transition duration-150 hover:-translate-y-0.5 hover:border-sage-100 hover:shadow-md max-sm:min-h-44"
          key={deck.id}
        >
          <article>
            <div className="flex items-start justify-between">
              <span className="grid size-9 place-items-center rounded-xl bg-sage-50 text-forest-500">
                <BookOpen size={18} />
              </span>
            </div>
            <Link
              to={`/decks/${deck.id}`}
              className="mt-4 block text-base font-bold tracking-tight text-forest-800"
            >
              {deck.name}
            </Link>
            <p className="mb-3 mt-1 min-h-8 overflow-hidden text-ellipsis text-xs leading-normal text-sage-400">
              {deck.description || "Без описания"}
            </p>
            <div className="border-t border-sage-100 pt-3">
              <section aria-label="Карточки">
                <p className="m-0 mb-2 text-[11px] font-bold uppercase tracking-widest text-sage-500">
                  Карточки
                </p>
                <dl className="m-0 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-sage-600">Всего</dt>
                    <dd className="m-0 font-semibold text-forest-800">
                      {deck.cardCount}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-sage-600">Ещё не изучали</dt>
                    <dd className="m-0 font-semibold text-forest-800">
                      {deck.newBacklog ?? 0}
                    </dd>
                  </div>
                </dl>
              </section>
              <section
                aria-label="Сегодня"
                className="mt-4 rounded-xl bg-sage-50 p-3"
              >
                <p className="m-0 mb-2 text-[11px] font-bold uppercase tracking-widest text-sage-500">
                  Сегодня
                </p>
                <dl className="m-0 space-y-2 text-sm">
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-sage-600">Ответов дано</dt>
                    <dd className="m-0 font-semibold text-forest-800">
                      {deck.reviewsToday ?? 0}
                    </dd>
                  </div>
                  <div className="flex items-center justify-between gap-3">
                    <dt className="text-sage-600">Новых слов доступно</dt>
                    <dd className="m-0 font-semibold text-forest-800">
                      {deck.newAvailableToday ?? 0}
                    </dd>
                  </div>
                </dl>
              </section>
            </div>
            <div className="mt-3 flex justify-end gap-1 border-t border-sage-100 pt-2">
              <Button
                type="button"
                variant="ghost"
                aria-label={`Изменить колоду ${deck.name}`}
                onClick={() => onEdit(deck)}
                className="h-8 w-auto gap-1.5 rounded-md px-2 text-xs font-medium"
              >
                <Pencil size={14} />
                Изменить
              </Button>
              <Button
                type="button"
                variant="ghost"
                aria-label={`Удалить колоду ${deck.name}`}
                onClick={() => onDelete(deck)}
                className="h-8 w-auto gap-1.5 rounded-md px-2 text-xs font-medium hover:bg-coral-50 hover:text-coral-600"
              >
                <Trash2 size={14} />
                Удалить
              </Button>
            </div>
          </article>
        </Card>
      ))}
    </div>
  );
}
