import { useStatistics } from "../hooks/useStatistics";
import { ApiError } from "../api/client";
import { Card } from "../components/ui/card";
import { cn } from "../lib/utils";

export function StatisticsPage() {
  const { summary, activity } = useStatistics(30);
  if (summary.isPending || activity.isPending)
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p className="text-sm text-sage-500" role="status">
          Загружаем статистику…
        </p>
      </section>
    );
  if (summary.isError || activity.isError) {
    const error = summary.error ?? activity.error;
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p
          className="m-0 rounded-lg bg-coral-50 px-3 py-2 text-xs leading-normal text-coral-600"
          role="alert"
        >
          {error instanceof ApiError
            ? error.message
            : "Не удалось загрузить статистику."}
        </p>
      </section>
    );
  }
  const stats = summary.data;
  const days = activity.data.items;
  const maxReviews = Math.max(1, ...days.map((day) => day.reviewCount));
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <header className="mb-8">
        <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
          ВАШ ПРОГРЕСС
        </p>
        <h1 className="m-0 text-3xl tracking-tight text-forest-800 max-sm:text-2xl">
          Статистика
        </h1>
        <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
          Активность за последние 30 учебных дней · {activity.data.timezone},
          день начинается в{" "}
          {String(activity.data.dayStartHour).padStart(2, "0")}:00.
        </p>
      </header>
      <div className="mb-4 grid grid-cols-4 gap-3 max-sm:grid-cols-2">
        <StatCard
          label="Карточек всего"
          value={stats.cardCount}
          detail={`${stats.deckCount} колоды`}
          tone="green"
        />
        <StatCard
          label="Новых в запасе"
          value={stats.newBacklog}
          detail={`${stats.newAvailableToday} новых слов доступно сегодня`}
          tone="amber"
        />
        <StatCard
          label="Повторений сегодня"
          value={stats.reviewsToday}
          detail={`${stats.reviewAvailableToday} доступно сейчас`}
          tone="blue"
        />
        <StatCard
          label="Успешность"
          value={`${stats.successRatePercent}%`}
          detail="Трудно, Хорошо и Легко"
          tone="violet"
        />
      </div>
      <Card asChild className="p-5 max-sm:px-3 max-sm:py-4">
        <section aria-labelledby="activity-heading">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2
                className="mb-1 text-base text-forest-800"
                id="activity-heading"
              >
                Ритм занятий
              </h2>
              <p className="mb-0 text-xs text-sage-400">
                Количество ответов по учебным дням
              </p>
            </div>
            <span className="text-xs text-sage-600">
              {days.reduce((total, day) => total + day.reviewCount, 0)}{" "}
              повторений
            </span>
          </div>
          <div
            className="mt-6"
            role="img"
            aria-label="Столбчатая диаграмма количества повторений по дням за последние 30 дней"
          >
            <div className="flex w-full items-end gap-0.5 border-b border-sage-100">
              {days.map((day, index) => (
                <div
                  className="flex min-w-0 flex-1 flex-col items-center"
                  key={day.date}
                  title={`${day.date}: ${day.reviewCount} повторений`}
                >
                  <div className="flex h-40 w-full flex-col items-center justify-end gap-1">
                    <span className="h-3 shrink-0 text-xs text-sage-500">
                      {day.reviewCount || ""}
                    </span>
                    <span
                      className={cn(
                        "min-h-1 w-full max-w-3 shrink-0 rounded-t bg-sage-400",
                        index % 2 === 0 && "bg-forest-500",
                      )}
                      style={{
                        height: `${Math.max(day.reviewCount ? 10 : 3, (day.reviewCount / maxReviews) * 82)}%`,
                      }}
                    />
                  </div>
                  <span className="mt-2 hidden w-full text-center text-[10px] whitespace-nowrap text-sage-400 lg:block">
                    {formatActivityDate(day.date)}
                  </span>
                  <span className="mt-2 w-full text-center text-[10px] whitespace-nowrap text-sage-400 lg:hidden">
                    {formatActivityDay(day.date)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </section>
      </Card>
    </section>
  );
}

function formatActivityDate(value: string) {
  const date = new Date(`${value}T00:00:00Z`);
  return `${date.getUTCDate()}.${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

function formatActivityDay(value: string) {
  return new Date(`${value}T00:00:00Z`).getUTCDate();
}

function StatCard({
  label,
  value,
  detail,
  tone,
}: {
  label: string;
  value: number | string;
  detail: string;
  tone: string;
}) {
  return (
    <Card
      asChild
      className="relative flex min-h-36 flex-col items-start p-5 max-sm:min-h-32 max-sm:p-4"
    >
      <article>
        <span
          className={cn(
            "absolute top-4 right-4 size-2 rounded-full",
            tone === "green"
              ? "bg-forest-400"
              : tone === "amber"
                ? "bg-amber-300"
                : tone === "blue"
                  ? "bg-ocean-400"
                  : "bg-lavender-500",
          )}
        />
        <p className="mb-3 text-xs text-sage-500">{label}</p>
        <strong className="text-3xl tracking-tight text-forest-800">
          {value}
        </strong>
        <small className="mt-1 text-xs text-sage-400">{detail}</small>
      </article>
    </Card>
  );
}
