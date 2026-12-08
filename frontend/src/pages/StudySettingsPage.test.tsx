// @vitest-environment jsdom
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { StudySettingsPage } from "./StudySettingsPage";
import { getStudySettings, updateStudySettings } from "../api/study";

vi.mock("../api/study", () => ({
  getStudySettings: vi.fn(),
  updateStudySettings: vi.fn(),
}));
const settings = {
  newCardsPerDay: 10,
  reviewsPerDay: 100,
  sessionSize: 20,
  learningSteps: [1, 10],
  relearningSteps: [10],
  graduatingIntervalDays: 1,
  easyIntervalDays: 4,
  newOrder: "added" as const,
  newAfterReviewLimit: false,
  timezone: "Europe/Moscow",
  dayStartHour: 4,
  startsAt: "2026-11-01T01:00:00Z",
  endsAt: "2026-11-02T01:00:00Z",
};
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});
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
      <StudySettingsPage />
    </QueryClientProvider>,
  );
}

describe("StudySettingsPage", () => {
  it("saves zero as an explicit daily limit", async () => {
    vi.mocked(getStudySettings).mockResolvedValue(settings);
    vi.mocked(updateStudySettings).mockResolvedValue({
      ...settings,
      newCardsPerDay: 0,
    });
    mount();
    fireEvent.change(await screen.findByLabelText("Новых карточек в день"), {
      target: { value: "0" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить настройки" }),
    );
    await screen
      .findByText("Новая зона и граница дня вступят в силу", { exact: false })
      .catch(() => undefined);
    expect(vi.mocked(updateStudySettings).mock.calls[0]?.[0]).toMatchObject({
      newCardsPerDay: 0,
      timezone: "Europe/Moscow",
      dayStartHour: 4,
    });
  });

  it("keeps the form visible and explains invalid learning intervals", async () => {
    vi.mocked(getStudySettings).mockResolvedValue(settings);
    mount();
    fireEvent.change(
      await screen.findByLabelText("Первый дневной интервал, дни"),
      { target: { value: "8" } },
    );
    fireEvent.change(screen.getByLabelText("Интервал «Легко», дни"), {
      target: { value: "4" },
    });
    fireEvent.click(
      screen.getByRole("button", { name: "Сохранить настройки" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "не может быть меньше",
    );
    expect(
      (screen.getByLabelText("Интервал «Легко», дни") as HTMLInputElement)
        .value,
    ).toBe("4");
    expect(updateStudySettings).not.toHaveBeenCalled();
  });
});
