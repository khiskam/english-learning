import type { AudioStatus as AudioStatusValue } from "../../api/cards";
import { Badge } from "../ui/badge";
import { cn } from "../../lib/utils";

export function AudioStatus({ status }: { status: AudioStatusValue }) {
  return (
    <Badge
      className={cn(
        "border-0 bg-transparent p-0 text-xs",
        status === "ready"
          ? "text-forest-600"
          : status === "failed"
            ? "text-coral-600"
            : "text-sage-400",
      )}
      role="status"
    >
      {status === "ready"
        ? "Аудио готово"
        : status === "failed"
          ? "Аудио не создано"
          : "Аудио ожидает"}
    </Badge>
  );
}
