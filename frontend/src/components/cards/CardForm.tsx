import type { InputHTMLAttributes, ReactNode } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Card, CardInput } from "../../api/cards";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

const schema = z.object({
  word: z.string().trim().min(1, "Введите слово или выражение").max(300),
  definition: z.string().max(1000, "Максимум 1000 символов"),
  translation: z.string().trim().min(1, "Введите перевод").max(300),
  exampleEn: z.string().trim().min(1, "Введите пример на английском").max(1000),
  exampleRu: z.string().max(1000, "Максимум 1000 символов"),
});

export function CardForm({
  deckId,
  card,
  pending,
  onSave,
  onCancel,
}: {
  deckId: string;
  card?: Card;
  pending: boolean;
  onSave: (value: Omit<CardInput, "deckId">) => void;
  onCancel: () => void;
}) {
  const form = useForm<z.infer<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: {
      word: card?.word ?? "",
      definition: card?.definition ?? "",
      translation: card?.translation ?? "",
      exampleEn: card?.exampleEn ?? "",
      exampleRu: card?.exampleRu ?? "",
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent aria-labelledby="card-form-title" data-deck-id={deckId}>
        <form className="grid gap-4" onSubmit={form.handleSubmit(onSave)}>
          <div className="mb-1 flex items-start justify-between">
            <div>
              <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
                КАРТОЧКА
              </p>
              <DialogTitle asChild>
                <h2
                  className="m-0 text-xl tracking-tight text-forest-800"
                  id="card-form-title"
                >
                  {card ? "Изменить карточку" : "Новое слово"}
                </h2>
              </DialogTitle>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Закрыть"
              onClick={onCancel}
            >
              ×
            </Button>
          </div>
          <TextField
            id="card-word"
            label="Слово или выражение"
            placeholder="achieve"
            error={form.formState.errors.word?.message}
            {...form.register("word")}
          />
          <div className="grid gap-2">
            <label
              className="text-xs font-bold text-sage-700"
              htmlFor="card-definition"
            >
              Определение{" "}
              <span className="font-normal text-sage-400">необязательно</span>
            </label>
            <Textarea
              id="card-definition"
              placeholder="To succeed in getting something you want."
              aria-invalid={Boolean(form.formState.errors.definition)}
              {...form.register("definition")}
            />
            {form.formState.errors.definition && (
              <span className="text-xs text-coral-600">
                {form.formState.errors.definition.message}
              </span>
            )}
          </div>
          <TextField
            id="card-translation"
            label="Перевод"
            placeholder="достигать, добиваться"
            error={form.formState.errors.translation?.message}
            {...form.register("translation")}
          />
          <TextField
            id="card-example-en"
            label="Пример на английском"
            placeholder="She worked hard to achieve her goals."
            error={form.formState.errors.exampleEn?.message}
            {...form.register("exampleEn")}
          />
          <TextField
            id="card-example-ru"
            label={
              <>
                Перевод примера{" "}
                <span className="text-xs font-normal text-sage-400">
                  необязательно
                </span>
              </>
            }
            placeholder="Она усердно работала…"
            error={form.formState.errors.exampleRu?.message}
            {...form.register("exampleRu")}
          />
          <div className="mt-1 flex justify-end gap-2 border-t border-sage-100 pt-4">
            <Button type="button" variant="secondary" onClick={onCancel}>
              Отмена
            </Button>
            <Button disabled={pending}>
              {pending
                ? "Сохраняем…"
                : card
                  ? "Сохранить"
                  : "Добавить карточку"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function TextField({
  id,
  label,
  error,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & {
  label: ReactNode;
  error?: string;
}) {
  return (
    <div className="grid gap-2">
      <label className="text-xs font-bold text-sage-700" htmlFor={id}>
        {label}
      </label>
      <Input id={id} aria-invalid={Boolean(error)} {...props} />
      {error && <span className="text-xs text-coral-600">{error}</span>}
    </div>
  );
}
