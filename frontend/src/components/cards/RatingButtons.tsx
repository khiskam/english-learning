import type { Rating, ReviewHints } from "../../api/reviews";
import { Button } from "../ui/button";
import { cn } from "../../lib/utils";

const options: Array<{ rating: Rating; label: string; style: string }> = [
  {
    rating: "again",
    label: "Снова",
    style:
      "border border-coral-200 bg-coral-50 text-coral-500 hover:bg-coral-100",
  },
  {
    rating: "hard",
    label: "Трудно",
    style:
      "border border-amber-100 bg-amber-50 text-amber-500 hover:bg-amber-50",
  },
  {
    rating: "good",
    label: "Хорошо",
    style:
      "border border-sage-100 bg-sage-50 text-forest-500 hover:bg-sage-100",
  },
  {
    rating: "easy",
    label: "Легко",
    style:
      "border border-ocean-100 bg-ocean-50 text-ocean-500 hover:bg-sage-100",
  },
];

export function RatingButtons({
  hints,
  disabled,
  onRate,
}: {
  hints: ReviewHints;
  disabled: boolean;
  onRate: (rating: Rating) => void;
}) {
  return (
    <div
      className="grid grid-cols-4 gap-2"
      aria-label="Оцените, насколько легко вспомнили слово"
    >
      {options.map((option) => (
        <Button
          type="button"
          variant="outline"
          key={option.rating}
          className={cn(
            "min-h-12 flex-col gap-1 rounded-lg text-xs font-bold",
            option.style,
          )}
          aria-label={option.label}
          aria-describedby={`review-hint-${option.rating}`}
          disabled={disabled}
          onClick={() => onRate(option.rating)}
        >
          {option.label}
          <span
            id={`review-hint-${option.rating}`}
            className="text-[10px] font-normal opacity-80"
          >
            {hints[option.rating]}
          </span>
        </Button>
      ))}
    </div>
  );
}
