import { apiRequest } from "./client";
import type { AudioPart, AudioStatus } from "./cards";

export const generateAudio = (cardId: string, part: AudioPart) =>
  apiRequest<{ audioStatus: AudioStatus; audioRevision: number }>(
    `/cards/${cardId}/audio/generate/${part}`,
    { method: "POST" },
  );
export const audioUrl = (cardId: string, revision: number, part: AudioPart) =>
  `/api/cards/${cardId}/audio${part === "word" ? "/word" : ""}?revision=${revision}`;
