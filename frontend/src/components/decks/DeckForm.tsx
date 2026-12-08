import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";
import type { Deck, DeckInput } from "../../api/decks";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogTitle } from "../ui/dialog";
import { Input } from "../ui/input";
import { Textarea } from "../ui/textarea";

const schema = z.object({
  name: z.string().trim().min(1, "Введите название").max(120),
  description: z.string().max(2000, "Максимум 2000 символов"),
});

export function DeckForm({
  deck,
  pending,
  onSave,
  onCancel,
}: {
  deck?: Deck;
  pending: boolean;
  onSave: (value: DeckInput) => void;
  onCancel: () => void;
}) {
  const form = useForm<DeckInput>({
    resolver: zodResolver(schema),
    defaultValues: {
      name: deck?.name ?? "",
      description: deck?.description ?? "",
    },
  });
  return (
    <Dialog open onOpenChange={(open) => !open && onCancel()}>
      <DialogContent aria-labelledby="deck-form-title">
        <form className="grid gap-4" onSubmit={form.handleSubmit(onSave)}>
          <div className="mb-1 flex items-start justify-between">
            <div>
              <p className="text-xs font-bold tracking-widest text-sage-400 mb-2">
                МОЙ СЛОВАРЬ
              </p>
              <DialogTitle asChild>
                <h2
                  className="m-0 text-xl tracking-tight text-forest-800"
                  id="deck-form-title"
                >
                  {deck ? "Изменить колоду" : "Новая колода"}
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
          <div className="grid gap-2">
            <label
              className="text-xs font-bold text-sage-700"
              htmlFor="deck-name"
            >
              Название
            </label>
            <Input
              autoFocus
              id="deck-name"
              placeholder="Например, Travel English"
              aria-invalid={Boolean(form.formState.errors.name)}
              {...form.register("name")}
            />
            {form.formState.errors.name && (
              <span className="text-xs text-coral-600">
                {form.formState.errors.name.message}
              </span>
            )}
          </div>
          <div className="grid gap-2">
            <label
              className="text-xs font-bold text-sage-700"
              htmlFor="deck-description"
            >
              Описание{" "}
              <span className="text-xs font-normal text-sage-400">
                необязательно
              </span>
            </label>
            <Textarea
              id="deck-description"
              rows={3}
              placeholder="Коротко о теме колоды"
              {...form.register("description")}
            />
            {form.formState.errors.description && (
              <span className="text-xs text-coral-600">
                {form.formState.errors.description.message}
              </span>
            )}
          </div>
          <div className="mt-1 flex justify-end gap-2 border-t border-sage-100 pt-4">
            <Button type="button" variant="secondary" onClick={onCancel}>
              Отмена
            </Button>
            <Button disabled={pending}>
              {pending ? "Сохраняем…" : deck ? "Сохранить" : "Создать колоду"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
