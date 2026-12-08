import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { RatingButtons } from "../components/cards/RatingButtons";
import { StudyCard } from "../components/cards/StudyCard";
import { StudySummary } from "../components/cards/StudySummary";
import { useStudySession } from "../hooks/useStudySession";
import { ApiError } from "../api/client";
import { useCardAudio } from "../hooks/useCardAudio";
import { Button } from "../components/ui/button";

export function StudyPage() {
  const session = useStudySession();
  const audio = useCardAudio();
  if (session.queue.isPending)
    return (
      <section className="mx-auto min-h-screen w-full max-w-3xl px-8 pt-12 pb-16 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p className="text-sm text-sage-500" role="status">
          Готовим ограниченный подход…
        </p>
      </section>
    );
  if (session.queue.isError)
    return (
      <section className="mx-auto min-h-screen w-full max-w-3xl px-8 pt-12 pb-16 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <div
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {session.queue.error instanceof ApiError
            ? session.queue.error.message
            : session.queue.error.message}
        </div>
        <Link
          className="mt-4 inline-flex items-center gap-2 text-xs font-semibold text-sage-500 hover:text-forest-600"
          to="/"
        >
          <ArrowLeft size={15} />
          На главную
        </Link>
      </section>
    );

  const overview = session.session?.overview;
  if (!session.current) {
    return (
      <section className="mx-auto min-h-screen w-full max-w-3xl px-8 pt-12 pb-16 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <Link
          className="mb-6 inline-flex items-center gap-2 text-xs font-semibold text-sage-500 hover:text-forest-600"
          to="/"
        >
          <ArrowLeft size={15} />
          На главную
        </Link>
        {session.cards.length > 0 || session.progress > 0 ? (
          <StudySummary
            processedCount={session.progress}
            targetCount={session.session?.targetCount ?? session.cards.length}
            answerCount={session.answerCount}
            nearestDueAt={session.nearestDueAt}
            blockedReason={overview?.blockedReason}
            reviewsOverLimit={overview?.reviewsOverLimit ?? 0}
            hasMoreToday={session.hasMoreToday}
            onNextApproach={session.nextApproach}
            nextPending={session.finishPending}
          />
        ) : (
          <div className="rounded-2xl border border-sage-100 bg-white p-8 text-center">
            <h1 className="text-xl text-forest-800">
              {overview?.totalCards
                ? "Пока нет доступных карточек"
                : "В колодах пока нет карточек"}
            </h1>
            <p className="mt-2 text-sm text-sage-500">
              {overview?.reviewsOverLimit
                ? `Сверх лимита осталось ${overview.reviewsOverLimit} повторений.`
                : overview?.learningPending
                  ? "Следующий короткий шаг появится в указанное время. Состояние занятия сохранено на сервере."
                  : "Когда карточки станут доступны, они появятся в следующем подходе."}
            </p>
            {overview?.nextLearningAt && (
              <p className="mt-2 text-sm text-forest-600">
                Следующий шаг:{" "}
                {new Date(overview.nextLearningAt).toLocaleString("ru-RU", {
                  dateStyle: "medium",
                  timeStyle: "short",
                })}
              </p>
            )}
            <div className="mt-5 flex justify-center gap-2">
              {session.hasMoreToday && (
                <Button
                  onClick={session.nextApproach}
                  disabled={session.finishPending}
                >
                  Следующий подход
                </Button>
              )}
              <Button asChild variant="secondary">
                <Link to="/decks">Открыть колоды</Link>
              </Button>
            </div>
          </div>
        )}
      </section>
    );
  }

  const card = session.current;
  return (
    <section className="mx-auto min-h-screen w-full max-w-3xl px-8 pt-12 pb-16 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <div className="mb-6 flex items-center justify-between">
        <Button
          className="px-0 text-xs font-semibold text-sage-500 hover:text-forest-600"
          variant="ghost"
          onClick={session.finishSession}
          disabled={session.finishPending}
        >
          <ArrowLeft size={15} />
          Завершить подход
        </Button>
        <span className="text-xs font-semibold text-sage-400">
          Подход из {session.session?.targetCount ?? session.cards.length}
        </span>
      </div>
      <div className="mb-2 flex justify-between text-xs text-sage-500">
        <span>
          Обработано {session.progress} из{" "}
          {session.session?.targetCount ?? session.cards.length}
        </span>
        <span>{session.answerCount} ответов</span>
      </div>
      <div className="mb-4 h-1 overflow-hidden rounded-full bg-sage-100">
        <span
          className="block h-full rounded-full bg-forest-400 transition-all duration-300"
          style={{
            width: `${session.session?.targetCount ? (session.progress / session.session.targetCount) * 100 : 0}%`,
          }}
        />
      </div>
      <StudyCard
        card={card}
        revealed={session.revealed}
        wordAudioPending={
          audio.generate.isPending &&
          audio.generate.variables?.cardId === card.id &&
          audio.generate.variables.part === "word"
        }
        exampleAudioPending={
          audio.generate.isPending &&
          audio.generate.variables?.cardId === card.id &&
          audio.generate.variables.part === "example"
        }
        onGenerateAudio={(part) =>
          audio.generate.mutateAsync({ cardId: card.id, part })
        }
      />
      {session.notice && (
        <p
          className="m-0 mt-3 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {session.notice}
        </p>
      )}
      {!session.revealed ? (
        <Button className="mt-4 w-full" onClick={session.reveal}>
          Показать ответ
        </Button>
      ) : (
        <>
          <p className="mt-5 mb-3 text-center text-xs text-sage-400">
            Насколько легко вспомнили?
          </p>
          <RatingButtons
            hints={card.reviewHints}
            disabled={session.reviewPending}
            onRate={session.rate}
          />
          {session.reviewPending && (
            <p className="mt-3 text-center text-sm text-sage-500" role="status">
              Сохраняем оценку…
            </p>
          )}
        </>
      )}
    </section>
  );
}
