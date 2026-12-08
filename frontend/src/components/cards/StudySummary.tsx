import { Link } from "react-router-dom";
import { Button } from "../ui/button";
import { Card } from "../ui/card";

export function StudySummary({
  processedCount,
  targetCount,
  answerCount,
  nearestDueAt,
  blockedReason,
  reviewsOverLimit,
  hasMoreToday,
  onNextApproach,
  nextPending,
}: {
  processedCount: number;
  targetCount: number;
  answerCount: number;
  nearestDueAt?: string;
  blockedReason?: string | null;
  reviewsOverLimit: number;
  hasMoreToday: boolean;
  onNextApproach: () => void;
  nextPending: boolean;
}) {
  const title =
    blockedReason === "daily_limit" || reviewsOverLimit > 0
      ? "Достигнут дневной лимит"
      : blockedReason === "waiting_for_learning"
        ? "Следующий шаг ещё не наступил"
        : processedCount > 0
          ? "Подход завершён"
          : "На сегодня всё выполнено";

  return (
    <Card
      asChild
      className="relative flex min-h-104 flex-col items-center justify-center overflow-hidden px-10 py-12 text-center max-sm:min-h-88 max-sm:p-6"
    >
      <section>
        <span className="mb-4 grid size-12 place-items-center rounded-2xl bg-amber-100 text-2xl text-amber-400">
          ✦
        </span>
        <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
          ЗАНЯТИЕ
        </p>
        <h1 className="mb-2 text-3xl tracking-tight text-forest-800">
          {title}
        </h1>
        <p className="mb-0 max-w-sm text-sm leading-relaxed text-sage-500">
          Обработано {processedCount} из {targetCount} карточек подхода ·
          ответов: {answerCount}.
        </p>
        {reviewsOverLimit > 0 && (
          <p className="mt-3 text-sm text-sage-500">
            Повторений сверх дневного лимита: {reviewsOverLimit}
          </p>
        )}
        {nearestDueAt && (
          <p className="mt-4 rounded-lg bg-sage-50 px-3 py-2 text-xs text-sage-500">
            Следующий шаг:{" "}
            <strong className="text-forest-600">
              {new Date(nearestDueAt).toLocaleString("ru-RU", {
                dateStyle: "medium",
                timeStyle: "short",
              })}
            </strong>
          </p>
        )}
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          {hasMoreToday && (
            <Button onClick={onNextApproach} disabled={nextPending}>
              {nextPending ? "Готовим…" : "Следующий подход"}
            </Button>
          )}
          <Button asChild variant="secondary">
            <Link to="/">На главную</Link>
          </Button>
          <Button asChild variant="secondary">
            <Link to="/statistics">Статистика</Link>
          </Button>
        </div>
      </section>
    </Card>
  );
}
