import { useEffect, useState } from "react";
import type { Card } from "../../api/cards";
import type { AudioPart } from "../../api/cards";
import { audioUrl } from "../../api/audio";
import { AudioPlayer } from "./AudioPlayer";
import { Card as Surface } from "../ui/card";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

export function StudyCard({
  card,
  revealed,
  wordAudioPending,
  exampleAudioPending,
  onGenerateAudio,
}: {
  card: Card;
  revealed: boolean;
  wordAudioPending?: boolean;
  exampleAudioPending?: boolean;
  onGenerateAudio?: (part: AudioPart) => Promise<unknown>;
}) {
  const [translationRevealed, setTranslationRevealed] = useState(false);

  useEffect(() => {
    setTranslationRevealed(false);
  }, [card.id, revealed]);

  return (
    <Surface
      asChild
      className={cn(
        "relative flex min-h-88 flex-col items-center justify-center px-8 py-10 text-center transition-colors",
        revealed && "bg-sage-50",
      )}
    >
      <article aria-live="polite">
        <span className="absolute top-6 text-xs font-bold tracking-widest text-sage-400">
          {revealed ? "ОТВЕТ" : "ВСПОМНИТЕ ПЕРЕВОД"}
        </span>
        <h2 className="mt-4 mb-0 font-serif text-4xl font-medium tracking-tight text-forest-800">
          {card.word}
        </h2>
        <div className="mt-3 flex w-full justify-center">
          <div className="w-full max-w-80">
            <p className="mb-1 text-[11px] font-semibold text-sage-500">
              Слово
            </p>
            <AudioPlayer
              src={audioUrl(card.id, card.wordAudioRevision, "word")}
              label="Слово"
              status={card.wordAudioStatus}
              autoPlay={!revealed}
              pending={wordAudioPending}
              onGenerate={
                onGenerateAudio ? () => onGenerateAudio("word") : undefined
              }
            />
          </div>
        </div>
        {revealed ? (
          <div className="w-full max-w-lg">
            <p className="mt-4 mb-3 text-xl font-semibold text-forest-600">
              {card.definition}
            </p>
            <div className="mb-3">
              <Button
                className="text-xs text-sage-500"
                variant="link"
                type="button"
                aria-expanded={translationRevealed}
                onClick={() => setTranslationRevealed((open) => !open)}
              >
                {translationRevealed ? "Скрыть перевод" : "Показать перевод"}
              </Button>
              {translationRevealed && (
                <p className="mt-1 mb-0 text-sm leading-relaxed text-sage-600">
                  {card.translation}
                </p>
              )}
            </div>
            <blockquote className="mx-auto mb-0 max-w-md border-l-2 text-left border-sage-100 pl-4 text-sm italic leading-relaxed text-sage-600">
              {card.exampleEn}
            </blockquote>
            {card.exampleRu && (
              <p className="m-0 text-xs leading-normal text-sage-400">
                {card.exampleRu}
              </p>
            )}
            <div className="mt-4 flex justify-center">
              <div className="w-full max-w-80">
                <p className="mb-1 text-[11px] font-semibold text-sage-500">
                  Пример
                </p>
                <AudioPlayer
                  src={audioUrl(card.id, card.audioRevision, "example")}
                  label="Пример"
                  status={card.audioStatus}
                  autoPlay={revealed}
                  pending={exampleAudioPending}
                  onGenerate={
                    onGenerateAudio
                      ? () => onGenerateAudio("example")
                      : undefined
                  }
                />
              </div>
            </div>
          </div>
        ) : (
          <p className="mt-4 text-xs text-sage-400">
            Попробуйте вспомнить значение, затем откройте ответ.
          </p>
        )}
      </article>
    </Surface>
  );
}
