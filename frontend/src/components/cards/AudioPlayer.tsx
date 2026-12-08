import { useEffect, useRef, useState } from "react";
import { Headphones, RotateCw } from "lucide-react";
import type { AudioStatus as AudioStatusValue } from "../../api/cards";
import { AudioStatus } from "./AudioStatus";
import { Button } from "../ui/button";

export function AudioPlayer({
  src,
  label = "Английский пример",
  status,
  pending,
  onGenerate,
  autoPlay = false,
}: {
  src: string;
  label?: string;
  status: AudioStatusValue;
  pending?: boolean;
  onGenerate?: () => Promise<unknown>;
  autoPlay?: boolean;
}) {
  const [playbackError, setPlaybackError] = useState(false);
  const audioRef = useRef<HTMLAudioElement>(null);

  useEffect(() => {
    if (!autoPlay || status !== "ready") return;

    const audio = audioRef.current;
    if (!audio) return;

    void audio.play().catch(() => {
      // Browsers may block autoplay until the user interacts with the page.
    });

    return () => audio.pause();
  }, [autoPlay, src, status]);

  const retry = async () => {
    if (!onGenerate) return;
    try {
      await onGenerate();
      setPlaybackError(false);
    } catch {
      setPlaybackError(true);
    }
  };

  if (status === "ready" && !playbackError)
    return (
      <div className="flex w-full min-w-0 max-w-full flex-col gap-1">
        <audio
          ref={audioRef}
          className="block w-80 min-w-0 max-w-full"
          controls
          preload="none"
          src={src}
          onError={() => setPlaybackError(true)}
          aria-label={`Прослушать: ${label.toLowerCase()}`}
        >
          Ваш браузер не поддерживает аудио.
        </audio>
      </div>
    );

  return (
    <div className="flex flex-col items-end gap-1">
      <AudioStatus status={playbackError ? "failed" : status} />
      {onGenerate && (status !== "ready" || playbackError) && (
        <Button
          type="button"
          variant="link"
          className="inline-flex min-h-0 items-center gap-1 border-0 bg-transparent p-0 text-xs font-medium text-sage-500 hover:text-forest-600 disabled:cursor-wait disabled:opacity-60"
          disabled={pending}
          onClick={() => void retry()}
        >
          {pending ? (
            <RotateCw size={13} className="animate-spin" />
          ) : (
            <Headphones size={13} />
          )}
          {pending
            ? "Создаём…"
            : status === "failed" || playbackError
              ? "Повторить"
              : "Создать аудио"}
        </Button>
      )}
    </div>
  );
}
