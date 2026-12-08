// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudyPage } from "./StudyPage";
import { submitReview } from "../api/reviews";
import { generateAudio } from "../api/audio";
import { getStudySession, startStudySession } from "../api/study";
import type { StudySession, StudySessionCard } from "../api/study";

vi.mock("../api/audio", async (original) => ({
  ...(await original<typeof import("../api/audio")>()),
  generateAudio: vi.fn(),
}));
vi.mock("../api/reviews", () => ({ submitReview: vi.fn() }));
vi.mock("../api/study", () => ({
  startStudySession: vi.fn(),
  getStudySession: vi.fn(),
  finishStudySession: vi.fn(),
}));

const hints = {
  again: "<1 минута",
  hard: "<6 минут",
  good: "<10 минут",
  easy: "4 дня",
};
const cards: StudySessionCard[] = Array.from({ length: 21 }, (_, index) => ({
  id: `card-${index}`,
  sessionItemId: `item-${index}`,
  processedAt: null,
  answerCount: 0,
  deckId: "deck-1",
  word: `word ${index}`,
  definition: null,
  translation: `перевод ${index}`,
  exampleEn: `Example ${index}.`,
  exampleRu: null,
  repetitions: 0,
  intervalDays: 0,
  easeFactor: 2.5,
  dueAt: "2026-11-01T12:00:00.000Z",
  reviewVersion: 0,
  studyState: "new" as const,
  learningStep: 0,
  firstStudiedAt: null,
  previousIntervalDays: null,
  reviewHints: hints,
  audioStatus: "pending" as const,
  audioRevision: 0,
  wordAudioStatus: "pending" as const,
  wordAudioRevision: 0,
  createdAt: "2026-11-01T12:00:00.000Z",
  updatedAt: "2026-11-01T12:00:00.000Z",
}));
const overview = {
  totalCards: 21,
  newBacklog: 21,
  newAvailableToday: 10,
  reviewAvailableToday: 0,
  learningDueNow: 0,
  learningPending: 0,
  reviewsOverLimit: 0,
  nextLearningAt: null,
  blockedReason: null,
  timezone: "UTC",
  studyDay: {
    key: "2026-11-01",
    startsAt: "2026-11-01T04:00:00Z",
    endsAt: "2026-11-02T04:00:00Z",
  },
};
let sessionData: StudySession;

function makeSession(
  items = cards.slice(0, 10),
  overrides: Partial<StudySession> = {},
): StudySession {
  return {
    id: "session-1",
    deckId: "deck-1",
    cards: items,
    targetCount: items.length,
    processedCount: items.filter((card) => card.processedAt !== null).length,
    answerCount: items.reduce((total, card) => total + card.answerCount, 0),
    finishedAt: null,
    overview,
    ...overrides,
  };
}
function mount() {
  return render(
    <QueryClientProvider
      client={
        new QueryClient({
          defaultOptions: {
            queries: { retry: false },
            mutations: { retry: false },
          },
        })
      }
    >
      <MemoryRouter>
        <StudyPage />
      </MemoryRouter>
    </QueryClientProvider>,
  );
}
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("StudyPage", () => {
  it("starts with the server-sized approach instead of loading the whole backlog", async () => {
    sessionData = makeSession();
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    mount();
    expect(await screen.findByRole("heading", { name: "word 0" })).toBeTruthy();
    expect(screen.getByText("Обработано 0 из 10")).toBeTruthy();
    expect(screen.getByText("Подход из 10")).toBeTruthy();
    expect(startStudySession).toHaveBeenCalledWith(undefined);
  });

  it("uses the server session id and refreshes progress after an accepted answer", async () => {
    vi.spyOn(Date, "now").mockReturnValue(
      new Date("2026-11-01T12:00:00Z").getTime(),
    );
    sessionData = makeSession();
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    vi.mocked(submitReview).mockImplementation(
      async (_id, _rating, _version, sessionId) => {
        expect(sessionId).toBe("session-1");
        sessionData = makeSession(
          [
            {
              ...cards[0],
              processedAt: "2026-11-01T12:00:00Z",
              answerCount: 1,
              studyState: "learning",
              dueAt: "2026-11-01T12:10:00Z",
              reviewVersion: 1,
            },
            ...cards.slice(1, 10),
          ],
          { processedCount: 1, answerCount: 1 },
        );
        return {
          reviewId: "review-1",
          schedule: {
            repetitions: 0,
            intervalDays: 0,
            easeFactor: 2.5,
            dueAt: "2026-11-01T12:10:00Z",
          },
          reviewVersion: 1,
          reviewHints: hints,
        };
      },
    );
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Показать ответ" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Хорошо" }));
    expect(await screen.findByRole("heading", { name: "word 1" })).toBeTruthy();
    expect(screen.getByText("Обработано 1 из 10")).toBeTruthy();
    expect(submitReview).toHaveBeenCalledWith("card-0", "good", 0, "session-1");
  });

  it("restores an in-progress session after reload", async () => {
    vi.spyOn(Date, "now").mockReturnValue(
      new Date("2026-11-01T12:00:00Z").getTime(),
    );
    const restored = makeSession(
      [
        {
          ...cards[0],
          processedAt: "2026-11-01T12:00:00Z",
          answerCount: 1,
          studyState: "learning",
          dueAt: "2026-11-01T12:10:00Z",
          reviewVersion: 1,
        },
        ...cards.slice(1, 10),
      ],
      { processedCount: 1, answerCount: 1 },
    );
    vi.mocked(startStudySession).mockResolvedValue(restored);
    mount();
    expect(await screen.findByRole("heading", { name: "word 1" })).toBeTruthy();
    expect(screen.getByText("Обработано 1 из 10")).toBeTruthy();
  });

  it.each(["learning", "relearning"] as const)(
    "waits for a %s card’s interval after all words were shown",
    async (studyState) => {
      vi.spyOn(Date, "now").mockReturnValue(
        new Date("2026-11-01T12:00:00Z").getTime(),
      );
      sessionData = makeSession(
        [
          {
            ...cards[0],
            processedAt: "2026-11-01T12:00:00Z",
            answerCount: 1,
            studyState,
            dueAt: "2026-11-01T12:10:00Z",
            reviewVersion: 1,
          },
        ],
        {
          processedCount: 1,
          answerCount: 1,
          overview: {
            ...overview,
            newAvailableToday: 0,
            learningPending: 1,
            nextLearningAt: "2026-11-01T12:10:00Z",
            blockedReason: "waiting_for_learning",
          },
        },
      );
      vi.mocked(startStudySession).mockImplementation(async () => sessionData);
      mount();
      expect(
        await screen.findByRole("heading", {
          name: "Следующий шаг ещё не наступил",
        }),
      ).toBeTruthy();
      expect(screen.queryByRole("heading", { name: "word 0" })).toBeNull();
      expect(
        screen.queryByRole("button", { name: "Показать ответ" }),
      ).toBeNull();
      expect(submitReview).not.toHaveBeenCalled();
    },
  );

  it("chooses ready short-step words randomly and keeps the card stable on reveal", async () => {
    vi.spyOn(Date, "now").mockReturnValue(
      new Date("2026-11-01T12:10:00Z").getTime(),
    );
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    sessionData = makeSession(
      cards.slice(0, 3).map((card) => ({
        ...card,
        processedAt: "2026-11-01T12:00:00Z",
        answerCount: 1,
        studyState: "learning",
        dueAt: "2026-11-01T12:10:00Z",
      })),
    );
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    mount();
    expect(await screen.findByRole("heading", { name: "word 2" })).toBeTruthy();
    vi.mocked(Math.random).mockReturnValue(0);
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
    sessionData = {
      ...sessionData,
      cards: sessionData.cards.map((card) => ({
        ...card,
        updatedAt: "2026-11-01T12:11:00Z",
      })),
    };
    fireEvent(document, new Event("visibilitychange"));
    await waitFor(() => expect(startStudySession).toHaveBeenCalledTimes(2));
    expect(screen.getByRole("heading", { name: "word 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Показать ответ" }));
    expect(screen.getByRole("heading", { name: "word 2" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Показать перевод" }));
    expect(screen.getByText("перевод 2")).toBeTruthy();
  });

  it("randomizes short-step words when they first enter a session too", async () => {
    vi.spyOn(Date, "now").mockReturnValue(
      new Date("2026-11-01T12:10:00Z").getTime(),
    );
    vi.spyOn(Math, "random").mockReturnValue(0.9);
    sessionData = makeSession(
      cards.slice(0, 3).map((card) => ({
        ...card,
        studyState: "relearning",
        dueAt: "2026-11-01T12:10:00Z",
      })),
    );
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    mount();
    expect(await screen.findByRole("heading", { name: "word 2" })).toBeTruthy();
  });

  it("waits after pressing a short interval and resumes the same session when it expires", async () => {
    const startedAt = new Date("2026-11-01T12:00:00Z").getTime();
    const now = vi.spyOn(Date, "now").mockReturnValue(startedAt);
    sessionData = makeSession(cards.slice(0, 1), {
      overview: { ...overview, newAvailableToday: 1 },
    });
    vi.mocked(startStudySession).mockImplementation(async () => {
      if (Date.now() >= startedAt + 600_000) {
        sessionData = {
          ...sessionData,
          overview: {
            ...sessionData.overview,
            learningDueNow: 1,
            learningPending: 0,
            nextLearningAt: null,
            blockedReason: null,
          },
        };
      }
      return sessionData;
    });
    vi.mocked(submitReview).mockImplementation(async () => {
      sessionData = makeSession(
        [
          {
            ...cards[0],
            processedAt: "2026-11-01T12:00:00Z",
            answerCount: 1,
            studyState: "learning",
            reviewVersion: 1,
            dueAt: "2026-11-01T12:10:00Z",
          },
        ],
        {
          overview: {
            ...overview,
            newAvailableToday: 0,
            learningPending: 1,
            nextLearningAt: "2026-11-01T12:10:00Z",
            blockedReason: "waiting_for_learning",
          },
        },
      );
      return {
        reviewId: "review-1",
        schedule: {
          repetitions: 0,
          intervalDays: 0,
          easeFactor: 2.5,
          dueAt: "2026-11-01T12:10:00Z",
        },
        reviewVersion: 1,
        reviewHints: hints,
      };
    });
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Показать ответ" }),
    );
    vi.useFakeTimers({
      toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval"],
    });
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Хорошо" }));
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(
      screen.getByRole("heading", { name: "Следующий шаг ещё не наступил" }),
    ).toBeTruthy();
    expect(screen.queryByRole("heading", { name: "word 0" })).toBeNull();
    now.mockReturnValue(startedAt + 599_000);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(599_000);
    });
    expect(screen.queryByRole("heading", { name: "word 0" })).toBeNull();
    now.mockReturnValue(startedAt + 600_010);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1_020);
    });
    expect(screen.getByRole("heading", { name: "word 0" })).toBeTruthy();
    expect(screen.getByText("Обработано 1 из 1")).toBeTruthy();
    expect(submitReview).toHaveBeenCalledTimes(1);
  });

  it("shows a learning card that becomes due while the initial request is in flight", async () => {
    const dueAt = new Date("2026-11-01T12:10:00Z").getTime();
    const now = vi.spyOn(Date, "now").mockReturnValue(dueAt - 100);
    sessionData = makeSession(
      [
        {
          ...cards[0],
          studyState: "learning",
          processedAt: "2026-11-01T12:00:00Z",
          dueAt: "2026-11-01T12:10:00Z",
          answerCount: 1,
        },
      ],
      {
        overview: {
          ...overview,
          newAvailableToday: 0,
          learningDueNow: 1,
          nextLearningAt: null,
        },
      },
    );
    vi.mocked(startStudySession).mockImplementation(async () => {
      now.mockReturnValue(dueAt + 100);
      return sessionData;
    });
    mount();
    expect(await screen.findByRole("heading", { name: "word 0" })).toBeTruthy();
  });

  it("stops showing new words if the daily review limit blocks them", async () => {
    sessionData = makeSession(cards.slice(0, 1), {
      overview: {
        ...overview,
        newAvailableToday: 0,
        reviewsOverLimit: 50,
        blockedReason: "daily_limit",
      },
    });
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    mount();
    expect(
      await screen.findByRole("heading", { name: "Достигнут дневной лимит" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Показать ответ" })).toBeNull();
  });

  it("checks session state after a network failure without blindly resubmitting", async () => {
    sessionData = makeSession(cards.slice(0, 1));
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    vi.mocked(submitReview).mockRejectedValue(new Error("network failure"));
    vi.mocked(getStudySession).mockResolvedValue(sessionData);
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Показать ответ" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Хорошо" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(submitReview).toHaveBeenCalledTimes(1);
    expect(getStudySession).toHaveBeenCalledWith("session-1");
    expect(screen.getByRole("heading", { name: "word 0" })).toBeTruthy();
  });

  it("keeps audio generation available for cards in the server session", async () => {
    sessionData = makeSession(cards.slice(0, 1));
    vi.mocked(startStudySession).mockImplementation(async () => sessionData);
    vi.mocked(generateAudio).mockResolvedValue({
      audioStatus: "ready",
      audioRevision: 1,
    });
    mount();
    fireEvent.click(
      await screen.findByRole("button", { name: "Показать ответ" }),
    );
    fireEvent.click(
      (await screen.findAllByRole("button", { name: "Создать аудио" }))[1],
    );
    await waitFor(() =>
      expect(generateAudio).toHaveBeenCalledWith("card-0", "example"),
    );
  });
});
