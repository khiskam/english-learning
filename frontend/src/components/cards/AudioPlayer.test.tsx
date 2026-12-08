import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { AudioPlayer } from "./AudioPlayer";

describe("AudioPlayer retry", () => {
  it("re-mounts a ready audio source after a successful retry", async () => {
    const user = userEvent.setup();
    const onGenerate = vi.fn().mockResolvedValue({
      audioStatus: "ready",
      audioRevision: 4,
    });
    const { container } = render(
      <AudioPlayer
        src="/api/cards/card-1/audio?revision=4"
        status="ready"
        onGenerate={onGenerate}
      />,
    );
    const initialAudio = screen.getByLabelText("Прослушать: английский пример");

    fireEvent.error(initialAudio);
    expect(container.querySelector("audio")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Повторить" }));

    await waitFor(() =>
      expect(
        screen.getByLabelText("Прослушать: английский пример"),
      ).toBeTruthy(),
    );
    expect(onGenerate).toHaveBeenCalledTimes(1);
    expect(container.querySelector("audio")).not.toBe(initialAudio);
  });
});
