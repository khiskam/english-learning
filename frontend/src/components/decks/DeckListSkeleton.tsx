import { Card } from "../ui/card";
import { Skeleton } from "../ui/skeleton";

export function DeckListSkeleton() {
  return (
    <div
      className="grid grid-cols-3 gap-4 max-md:grid-cols-2 max-sm:grid-cols-1"
      role="status"
      aria-label="Загрузка колод"
    >
      <span className="sr-only">Загружаем колоды…</span>
      {Array.from({ length: 6 }, (_, index) => (
        <Card
          aria-hidden="true"
          className="min-h-48 space-y-4 p-4 max-sm:min-h-44"
          key={index}
        >
          <Skeleton className="size-9 rounded-xl" />
          <div className="space-y-2">
            <Skeleton className="h-5 w-2/3" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-4/5" />
          </div>
          <div className="space-y-3 border-t border-sage-100 pt-3">
            <Skeleton className="h-3 w-20" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
          <div className="space-y-3 rounded-xl bg-sage-50 p-3">
            <Skeleton className="h-3 w-16" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-full" />
          </div>
        </Card>
      ))}
    </div>
  );
}
