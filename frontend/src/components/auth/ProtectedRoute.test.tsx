import { QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router-dom";
import { afterEach, expect, it, vi } from "vitest";
import { resetApiSession } from "../../api/client";
import { queryClient } from "../../lib/query-client";
import { ProtectedRoute } from "./ProtectedRoute";

afterEach(() => {
  cleanup();
  queryClient.clear();
  resetApiSession();
  vi.unstubAllGlobals();
});

function renderProtectedPage() {
  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/decks"]}>
        <Routes>
          <Route element={<ProtectedRoute />}>
            <Route path="/decks" element={<h1>Мои колоды</h1>} />
          </Route>
          <Route path="/login" element={<h1>Вход</h1>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
}

it("keeps a protected page open when access expires and refresh is valid", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({ message: "expired" }, { status: 401 }),
      )
      .mockResolvedValueOnce(Response.json({ token: "csrf" }))
      .mockResolvedValueOnce(Response.json({ status: "ok" }))
      .mockResolvedValueOnce(Response.json({ id: "user-1" })),
  );
  renderProtectedPage();

  expect(await screen.findByRole("heading")).toHaveProperty(
    "textContent",
    "Мои колоды",
  );
  expect(screen.queryByText("Вход")).toBeNull();
});

it("redirects to login when refresh expires instead of leaving the session check pending", async () => {
  queryClient.setQueryData(["user", "me"], { id: "user-1" });
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ token: "csrf" }))
      .mockResolvedValueOnce(Response.json({}, { status: 401 })),
  );
  renderProtectedPage();

  expect(await screen.findByRole("heading", { name: "Вход" })).toBeTruthy();
  expect(queryClient.getQueryData(["user", "me"])).toBeUndefined();
});
