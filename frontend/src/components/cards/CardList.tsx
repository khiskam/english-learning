import { Headphones, Pencil, Trash2 } from "lucide-react";
import type { Card } from "../../api/cards";
import type { AudioPart } from "../../api/cards";
import { audioUrl } from "../../api/audio";
import { AudioPlayer } from "./AudioPlayer";
import { Button } from "../ui/button";
import { Card as UiCard } from "../ui/card";

export function CardList({
  cards,
  onEdit,
  onDelete,
  onGenerate,
  generatingId,
  generatingPart,
}: {
  cards: Card[];
  onEdit: (card: Card) => void;
  onDelete: (card: Card) => void;
  onGenerate: (card: Card, part: AudioPart) => Promise<unknown>;
  generatingId?: string;
  generatingPart?: AudioPart;
}) {
  if (!cards.length)
    return (
      <UiCard className="flex min-h-56 flex-col items-center justify-center p-6 text-center">
        <span className="mb-3 grid size-11 place-items-center rounded-xl bg-sage-50 text-forest-500">
          <Headphones size={22} />
        </span>
        <h3 className="mb-1 text-sm text-forest-800">
          В этой колоде пока нет слов
        </h3>
        <p className="mb-3 max-w-xs text-xs leading-relaxed text-sage-400">
          Добавьте первую карточку, чтобы начать собирать личный словарь.
        </p>
      </UiCard>
    );
  return (
    <div className="grid gap-2">
      {cards.map((card) => (
        <UiCard
          asChild
          className="flex flex-wrap justify-between gap-4 p-4 px-5 max-sm:flex-col max-sm:gap-3"
          key={card.id}
        >
          <article>
            <div className="min-w-0 flex-1 sm:basis-48">
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 className="m-0 font-serif text-xl font-semibold text-forest-800">
                  {card.word}
                </h2>
                <span className="text-xs text-sage-500">
                  {card.translation}
                </span>
              </div>
              {card.definition && (
                <p className="mt-1 mb-0 text-xs leading-relaxed text-sage-500">
                  {card.definition}
                </p>
              )}
              <p className="mt-2 mb-0 text-xs leading-relaxed text-sage-700">
                {card.exampleEn}
              </p>
              {card.exampleRu && (
                <p className="m-0 text-xs leading-normal text-sage-400">
                  {card.exampleRu}
                </p>
              )}
            </div>
            <div className="ml-auto flex max-w-full shrink-0 flex-col items-end gap-2 max-sm:w-full max-sm:shrink max-sm:grid max-sm:min-w-0 max-sm:grid-cols-2 max-sm:items-center max-sm:justify-items-start">
              <div className="grid w-full gap-2">
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-sage-500">
                    Слово
                  </p>
                  <AudioPlayer
                    src={audioUrl(card.id, card.wordAudioRevision, "word")}
                    label="Слово"
                    status={card.wordAudioStatus}
                    pending={
                      generatingId === card.id && generatingPart === "word"
                    }
                    onGenerate={() => onGenerate(card, "word")}
                  />
                </div>
                <div>
                  <p className="mb-1 text-[11px] font-semibold text-sage-500">
                    Пример
                  </p>
                  <AudioPlayer
                    src={audioUrl(card.id, card.audioRevision, "example")}
                    label="Пример"
                    status={card.audioStatus}
                    pending={
                      generatingId === card.id && generatingPart === "example"
                    }
                    onGenerate={() => onGenerate(card, "example")}
                  />
                </div>
              </div>
              <span className="text-xs text-sage-400 max-sm:col-span-full max-sm:justify-self-end">
                Повторить {new Date(card.dueAt).toLocaleDateString("ru-RU")}
              </span>
              <div className="mt-px flex gap-1 max-sm:col-span-full">
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  aria-label={`Изменить ${card.word}`}
                  onClick={() => onEdit(card)}
                >
                  <Pencil size={15} />
                </Button>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="hover:bg-sage-50 hover:text-coral-600"
                  aria-label={`Удалить ${card.word}`}
                  onClick={() => onDelete(card)}
                >
                  <Trash2 size={15} />
                </Button>
              </div>
            </div>
          </article>
        </UiCard>
      ))}
    </div>
  );
}
