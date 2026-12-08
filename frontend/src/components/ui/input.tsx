import type { InputHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

export function Input({
  className,
  ...props
}: InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      className={cn(
        "min-h-11 w-full rounded-lg border border-sage-100 bg-white px-3 text-xs text-forest-800 placeholder:text-sage-300 focus-visible:border-forest-500 focus-visible:ring-2 focus-visible:ring-forest-ring disabled:bg-sage-50 disabled:text-sage-400",
        className,
      )}
      {...props}
    />
  );
}
