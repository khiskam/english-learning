import type { TextareaHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

export function Textarea({
  className,
  ...props
}: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <textarea
      className={cn(
        "min-h-20 w-full resize-y rounded-lg border border-sage-100 bg-white px-3 py-3 text-xs text-forest-800 placeholder:font-sans placeholder:text-sage-300 focus-visible:border-forest-500 focus-visible:ring-2 focus-visible:ring-forest-ring disabled:bg-sage-50 disabled:text-sage-400",
        className,
      )}
      {...props}
    />
  );
}
