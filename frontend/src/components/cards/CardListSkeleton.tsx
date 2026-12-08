import { Card } from "../ui/card";
import { Skeleton } from "../ui/skeleton";

export function CardListSkeleton() {
  return (
    <div className="grid gap-2" role="status" aria-label="Загрузка карточек">
      <span className="sr-only">Загружаем карточки…</span>
      {Array.from({ length: 4 }, (_, index) => (
        <Card
          aria-hidden="true"
          className="flex flex-wrap justify-between gap-4 p-4 px-5 max-sm:flex-col max-sm:gap-3"
          key={index}
        >
          <div className="min-w-0 flex-1 space-y-3 sm:basis-48">
            <div className="flex items-center gap-3">
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-4 w-20" />
            </div>
            <Skeleton className="h-3 w-3/4" />
            <Skeleton className="h-3 w-full" />
            <Skeleton className="h-3 w-2/3" />
          </div>
          <div className="ml-auto grid w-48 shrink-0 gap-2 max-sm:ml-0 max-sm:w-full">
            <div className="space-y-1">
              <Skeleton className="h-3 w-12" />
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
            <div className="space-y-1">
              <Skeleton className="h-3 w-16" />
              <Skeleton className="h-9 w-full rounded-lg" />
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <Skeleton className="size-8 rounded-lg" />
              <Skeleton className="size-8 rounded-lg" />
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
