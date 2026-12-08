import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ApiError } from "../api/client";
import { getStudySettings, updateStudySettings } from "../api/study";
import type { EffectiveStudySettings } from "../api/study";
import { Button } from "../components/ui/button";
import { Card } from "../components/ui/card";
import { Input } from "../components/ui/input";

type FormState = {
  newCardsPerDay: string;
  reviewsPerDay: string;
  learningSteps: string;
  relearningSteps: string;
  graduatingIntervalDays: string;
  easyIntervalDays: string;
  timezone: string;
  dayStartHour: string;
  newAfterReviewLimit: boolean;
};
const toForm = (settings: EffectiveStudySettings): FormState => ({
  newCardsPerDay: String(settings.newCardsPerDay),
  reviewsPerDay: String(settings.reviewsPerDay),
  learningSteps: settings.learningSteps.join(", "),
  relearningSteps: settings.relearningSteps.join(", "),
  graduatingIntervalDays: String(settings.graduatingIntervalDays),
  easyIntervalDays: String(settings.easyIntervalDays),
  timezone: settings.timezone,
  dayStartHour: String(settings.dayStartHour),
  newAfterReviewLimit: settings.newAfterReviewLimit,
});

export function StudySettingsPage() {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ["study", "settings"],
    queryFn: getStudySettings,
  });
  const [form, setForm] = useState<FormState>();
  const [validationError, setValidationError] = useState<string>();
  useEffect(() => {
    if (query.data) setForm(toForm(query.data));
  }, [query.data]);
  const save = useMutation({
    mutationFn: updateStudySettings,
    onSuccess: async () => {
      setValidationError(undefined);
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["study", "settings"] }),
        queryClient.invalidateQueries({ queryKey: ["study", "overview"] }),
        queryClient.invalidateQueries({ queryKey: ["statistics"] }),
        queryClient.invalidateQueries({ queryKey: ["decks"] }),
      ]);
    },
  });
  if (query.isPending)
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p role="status">Загружаем настройки…</p>
      </section>
    );
  if (query.isError || !form)
    return (
      <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
        <p role="alert">Не удалось загрузить настройки обучения.</p>
      </section>
    );
  const set = (key: keyof FormState, value: string | boolean) =>
    setForm((old) => (old ? { ...old, [key]: value } : old));
  const submit = () => {
    const newCardsPerDay = Number(form.newCardsPerDay);
    const reviewsPerDay = Number(form.reviewsPerDay);
    const graduatingIntervalDays = Number(form.graduatingIntervalDays);
    const easyIntervalDays = Number(form.easyIntervalDays);
    const dayStartHour = Number(form.dayStartHour);
    const learningSteps = form.learningSteps.split(",").map(Number);
    const relearningSteps = form.relearningSteps.split(",").map(Number);
    if (
      ![newCardsPerDay, reviewsPerDay].every(
        (value) => Number.isInteger(value) && value >= 0 && value <= 9999,
      )
    )
      return setValidationError(
        "Дневные лимиты должны быть целыми числами от 0 до 9999.",
      );
    if (
      ![learningSteps, relearningSteps].every(
        (steps) =>
          steps.length > 0 &&
          steps.every(
            (step, index) =>
              Number.isInteger(step) &&
              step >= 1 &&
              step <= 180 &&
              (!index || step > steps[index - 1]),
          ),
      )
    )
      return setValidationError(
        "Шаги укажите возрастающими целыми минутами от 1 до 180.",
      );
    if (easyIntervalDays < graduatingIntervalDays)
      return setValidationError(
        "Интервал «Легко» не может быть меньше интервала обучения.",
      );
    if (
      !Number.isInteger(dayStartHour) ||
      dayStartHour < 0 ||
      dayStartHour > 23
    )
      return setValidationError("Начало учебного дня: целый час от 0 до 23.");
    setValidationError(undefined);
    save.mutate({
      newCardsPerDay,
      reviewsPerDay,
      learningSteps,
      relearningSteps,
      graduatingIntervalDays,
      easyIntervalDays,
      dayStartHour,
      timezone: form.timezone,
      newAfterReviewLimit: form.newAfterReviewLimit,
    });
  };
  const field = (
    label: string,
    key: keyof FormState,
    hint: string,
    type = "number",
  ) => (
    <label className="grid gap-1 text-sm text-forest-800">
      {label}
      <Input
        type={type}
        value={String(form[key])}
        onChange={(event) => set(key, event.target.value)}
        aria-label={label}
      />
      <small className="text-xs text-sage-400">{hint}</small>
    </label>
  );
  return (
    <section className="mx-auto w-full max-w-6xl px-16 pt-12 pb-16 max-md:px-8 max-sm:px-4 max-sm:pt-8 max-sm:pb-12">
      <header className="mb-8">
        <p className="mb-2 text-xs font-bold tracking-widest text-sage-400">
          ОБУЧЕНИЕ
        </p>
        <h1 className="m-0 text-3xl tracking-tight text-forest-800 max-sm:text-2xl">
          Настройки повторения
        </h1>
        <p className="mt-2 mb-0 text-sm leading-relaxed text-sage-500">
          Лимит новых карточек действует отдельно для каждой колоды. Все
          доступные повторения и новые слова входят в одну тренировку.
        </p>
      </header>
      {save.error && (
        <p
          className="mb-4 rounded-lg bg-coral-50 p-3 text-sm text-coral-600"
          role="alert"
        >
          {save.error instanceof ApiError
            ? save.error.message
            : "Не удалось сохранить настройки."}
        </p>
      )}
      {validationError && (
        <p
          className="mb-4 rounded-lg bg-coral-50 p-3 text-sm text-coral-600"
          role="alert"
        >
          {validationError}
        </p>
      )}
      {query.data.pendingEffectiveAt && (
        <p className="mb-4 rounded-lg bg-amber-50 p-3 text-sm text-amber-700">
          Новая зона и граница дня вступят в силу{" "}
          {new Date(query.data.pendingEffectiveAt).toLocaleString("ru-RU")}.
        </p>
      )}
      <Card className="grid gap-5 p-6 max-sm:p-4">
        <div className="grid grid-cols-2 gap-4 max-sm:grid-cols-1">
          {field(
            "Новых карточек в день",
            "newCardsPerDay",
            "Лимит для каждой колоды; 0 отключает выдачу новых карточек.",
          )}
          {field(
            "Повторений в день",
            "reviewsPerDay",
            "Считаются разные изученные карточки.",
          )}
          {field(
            "Первый дневной интервал, дни",
            "graduatingIntervalDays",
            "Применяется после завершения коротких шагов.",
          )}
          {field(
            "Интервал «Легко», дни",
            "easyIntervalDays",
            "Для обучения и переучивания.",
          )}
          {field(
            "Час начала учебного дня",
            "dayStartHour",
            "По выбранной зоне; новая граница вступает после текущего дня.",
          )}
          {field(
            "Шаги обучения, минуты",
            "learningSteps",
            "Например: 1, 10.",
            "text",
          )}
          {field(
            "Шаги переучивания, минуты",
            "relearningSteps",
            "Например: 10.",
            "text",
          )}
          {field(
            "Часовой пояс IANA",
            "timezone",
            "Например: Europe/Moscow.",
            "text",
          )}
        </div>
        <label className="flex items-center gap-3 text-sm text-forest-800">
          <input
            type="checkbox"
            checked={form.newAfterReviewLimit}
            onChange={(event) =>
              set("newAfterReviewLimit", event.target.checked)
            }
          />
          Разрешать новые карточки после исчерпания лимита повторений
        </label>
        <div>
          <Button onClick={submit} disabled={save.isPending}>
            {save.isPending ? "Сохраняем…" : "Сохранить настройки"}
          </Button>
        </div>
      </Card>
    </section>
  );
}
