// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DeckStudySettings } from "./DeckStudySettings";
import { getDeckStudySettings, updateDeckStudySettings } from "../../api/study";

vi.mock("../../api/study", () => ({
  getDeckStudySettings: vi.fn(),
  updateDeckStudySettings: vi.fn(),
}));
const effective = {
  newCardsPerDay: 10,
  reviewsPerDay: 100,
  sessionSize: 20,
  learningSteps: [1, 10],
  relearningSteps: [10],
  graduatingIntervalDays: 1,
  easyIntervalDays: 4,
  newOrder: "added" as const,
  newAfterReviewLimit: false,
  timezone: "UTC",
  dayStartHour: 4,
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

describe("DeckStudySettings", () => {
  it("allows a zero override and writes nulls to restore inheritance", async () => {
    vi.mocked(getDeckStudySettings).mockResolvedValue(effective);
    vi.mocked(updateDeckStudySettings).mockResolvedValue(effective);
    render(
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
        <DeckStudySettings deckId="deck-1" />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByText("Настройки обучения"));
    fireEvent.change(screen.getByLabelText("Лимит новых"), {
      target: { value: "0" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить настройки колоды" }),
    );
    await waitFor(() =>
      expect(updateDeckStudySettings).toHaveBeenCalledWith("deck-1", {
        newCardsPerDay: 0,
        reviewsPerDay: null,
      }),
    );
  });

  it("shows an error without hiding inherited settings after a rejected save", async () => {
    vi.mocked(getDeckStudySettings).mockResolvedValue(effective);
    vi.mocked(updateDeckStudySettings).mockRejectedValue(
      new Error("save failed"),
    );
    render(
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
        <DeckStudySettings deckId="deck-1" />
      </QueryClientProvider>,
    );
    fireEvent.click(await screen.findByText("Настройки обучения"));
    fireEvent.change(screen.getByLabelText("Повторений в день"), {
      target: { value: "0" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить настройки колоды" }),
    );
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByPlaceholderText("Общие: 100")).toBeTruthy();
  });
});
