import { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { getDeckStudySettings, updateDeckStudySettings } from "../../api/study";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from "../ui/accordion";

export function DeckStudySettings({ deckId }: { deckId: string }) {
  const client = useQueryClient();
  const query = useQuery({
    queryKey: ["study", "settings", deckId],
    queryFn: () => getDeckStudySettings(deckId),
  });
  const [newLimit, setNewLimit] = useState("");
  const [reviewLimit, setReviewLimit] = useState("");
  useEffect(() => {
    if (query.data) {
      setNewLimit("");
      setReviewLimit("");
    }
  }, [query.data]);
  const save = useMutation({
    mutationFn: (input: Record<string, number | null>) =>
      updateDeckStudySettings(deckId, input),
    onSuccess: async () => {
      await Promise.all([
        client.invalidateQueries({ queryKey: ["study", "settings", deckId] }),
        client.invalidateQueries({ queryKey: ["study", "overview"] }),
        client.invalidateQueries({ queryKey: ["decks"] }),
      ]);
      setNewLimit("");
      setReviewLimit("");
    },
  });
  if (query.isPending)
    return (
      <p className="text-xs text-sage-400" role="status">
        Загружаем настройки колоды…
      </p>
    );
  if (query.isError)
    return (
      <p className="text-xs text-coral-600" role="alert">
        Не удалось загрузить настройки колоды.
      </p>
    );
  const field = (
    label: string,
    value: string,
    change: (next: string) => void,
  ) => (
    <label className="grid gap-1 text-xs text-forest-800">
      {label}
      <Input
        type="number"
        min={0}
        max={9999}
        aria-label={label}
        value={value}
        onChange={(event) => change(event.target.value)}
        placeholder={`Общие: ${label.includes("новых") ? query.data.newCardsPerDay : query.data.reviewsPerDay}`}
      />
      <small className="text-sage-400">
        Пустое поле наследует общую настройку.
      </small>
    </label>
  );
  return (
    <Accordion
      type="single"
      collapsible
      className="mb-6 rounded-xl border border-sage-100 bg-white px-4"
    >
      <AccordionItem value="study-settings" className="border-0">
        <AccordionTrigger className="text-sm font-semibold hover:no-underline">
          Настройки обучения
        </AccordionTrigger>
        <AccordionContent>
          <p className="text-xs text-sage-500">
            Пустое значение означает наследование. Ноль отключает дневную выдачу
            соответствующего типа.
          </p>
          <div className="mt-4 grid grid-cols-2 gap-3 max-sm:grid-cols-1">
            {field("Лимит новых", newLimit, setNewLimit)}
            {field("Повторений в день", reviewLimit, setReviewLimit)}
          </div>
          {save.error && (
            <p role="alert" className="mt-3 text-xs text-coral-600">
              Не удалось сохранить настройки колоды. Проверьте значения и
              повторите.
            </p>
          )}
          <Button
            className="mt-4"
            size="sm"
            disabled={save.isPending}
            onClick={() =>
              save.mutate({
                newCardsPerDay: newLimit === "" ? null : Number(newLimit),
                reviewsPerDay: reviewLimit === "" ? null : Number(reviewLimit),
              })
            }
          >
            {save.isPending ? "Сохраняем…" : "Сохранить настройки колоды"}
          </Button>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}
