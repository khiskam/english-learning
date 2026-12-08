import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, apiRequest, resetApiSession } from "./client";
import { queryClient } from "../lib/query-client";

afterEach(() => {
  resetApiSession();
  queryClient.clear();
  vi.unstubAllGlobals();
});

describe("apiRequest session refresh", () => {
  it.each([
    ["/auth/me", "GET"],
    ["/api/auth/me", "GET"],
    ["/auth/logout", "POST"],
  ])("refreshes expired access for %s", async (path, method) => {
    const fetchMock = vi.fn();
    if (method === "POST") {
      fetchMock.mockResolvedValueOnce(Response.json({ token: "csrf" }));
    }
    fetchMock.mockResolvedValueOnce(
      Response.json({ message: "expired" }, { status: 401 }),
    );
    if (method === "GET") {
      fetchMock.mockResolvedValueOnce(Response.json({ token: "csrf" }));
    }
    fetchMock
      .mockResolvedValueOnce(Response.json({ status: "ok" }))
      .mockResolvedValueOnce(
        method === "POST"
          ? new Response(null, { status: 204 })
          : Response.json({ id: "user-1" }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest(path, { method })).resolves.toEqual(
      method === "POST" ? undefined : { id: "user-1" },
    );
    expect(fetchMock).toHaveBeenCalledWith("/api/auth/refresh", {
      method: "POST",
      credentials: "include",
      headers: { "x-csrf-token": "csrf" },
    });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it.each([
    "/auth/login",
    "/auth/register",
    "/auth/refresh",
    "/auth/csrf",
    "/api/auth/login",
    "/api/auth/register",
    "/api/auth/refresh",
    "/api/auth/csrf",
  ])("does not refresh a failed public request to %s", async (path) => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(
        Response.json({ message: "unauthorized" }, { status: 401 }),
      );
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest(path)).rejects.toBeInstanceOf(ApiError);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("clears cached user data when refresh is rejected", async () => {
    queryClient.setQueryData(["user", "me"], { id: "user-1" });
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValueOnce(Response.json({}, { status: 401 }))
        .mockResolvedValueOnce(Response.json({ token: "csrf" }))
        .mockResolvedValueOnce(Response.json({}, { status: 401 })),
    );

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(queryClient.getQueryData(["user", "me"])).toBeUndefined();
  });

  it("does not refresh again if the retried session check is unauthorized", async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(Response.json({}, { status: 401 }))
      .mockResolvedValueOnce(Response.json({ token: "csrf" }))
      .mockResolvedValueOnce(Response.json({ status: "ok" }))
      .mockResolvedValueOnce(Response.json({}, { status: 401 }));
    vi.stubGlobal("fetch", fetchMock);

    await expect(apiRequest("/auth/me")).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it("shares one refresh between concurrent 401 responses and retries each request once", async () => {
    let protectedCalls = 0;
    let refreshCalls = 0;
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith("/auth/csrf")) return Response.json({ token: "csrf" });
      if (url.endsWith("/auth/refresh")) {
        refreshCalls += 1;
        return Response.json({ status: "ok" });
      }
      protectedCalls += 1;
      return protectedCalls <= 2
        ? Response.json({ message: "expired" }, { status: 401 })
        : Response.json({ value: url });
    });
    vi.stubGlobal("fetch", fetchMock);

    const results = await Promise.all([
      apiRequest<{ value: string }>("/users/me"),
      apiRequest<{ value: string }>("/decks"),
    ]);

    expect(refreshCalls).toBe(1);
    expect(protectedCalls).toBe(4);
    expect(results).toHaveLength(2);
  });
});
