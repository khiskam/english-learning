import { queryClient } from "../lib/query-client";

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string, message: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.name = "ApiError";
  }
}

let csrfToken: string | undefined;
let refreshPromise: Promise<void> | undefined;
const publicAuthPaths = new Set([
  "/auth/login",
  "/auth/register",
  "/auth/csrf",
  "/auth/refresh",
]);

async function getCsrfToken(): Promise<string> {
  if (csrfToken) return csrfToken;
  const response = await fetch("/api/auth/csrf", { credentials: "include" });
  if (!response.ok)
    throw new ApiError(
      response.status,
      "CSRF_UNAVAILABLE",
      "Не удалось начать защищённую сессию",
    );
  const body = (await response.json()) as { token: string };
  csrfToken = body.token;
  return csrfToken;
}

function isMutation(method: string): boolean {
  return !["GET", "HEAD", "OPTIONS"].includes(method.toUpperCase());
}

function clearSession(): void {
  csrfToken = undefined;
  queryClient.clear();
  window.dispatchEvent(new Event("auth-session-expired"));
}

async function refreshSession(): Promise<void> {
  if (!refreshPromise) {
    refreshPromise = (async () => {
      const token = await getCsrfToken();
      const response = await fetch("/api/auth/refresh", {
        method: "POST",
        credentials: "include",
        headers: { "x-csrf-token": token },
      });
      if (!response.ok)
        throw new ApiError(
          response.status,
          "SESSION_EXPIRED",
          "Сессия истекла",
        );
    })().finally(() => {
      refreshPromise = undefined;
    });
  }
  return refreshPromise;
}

async function send<T>(
  path: string,
  init: RequestInit,
  retried: boolean,
): Promise<T> {
  const apiPath = path.startsWith("/api/") ? path.slice(4) : path;
  const method = init.method ?? "GET";
  const headers = new Headers(init.headers);
  if (isMutation(method)) {
    headers.set("x-csrf-token", await getCsrfToken());
    if (init.body && !headers.has("content-type"))
      headers.set("content-type", "application/json");
  }
  const response = await fetch(`/api${apiPath}`, {
    ...init,
    headers,
    credentials: "include",
  });
  if (response.status === 401 && !retried && !publicAuthPaths.has(apiPath)) {
    try {
      await refreshSession();
      return send<T>(path, init, true);
    } catch (error) {
      clearSession();
      throw error;
    }
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as {
      code?: string;
      message?: string | string[];
    };
    throw new ApiError(
      response.status,
      body.code ?? `HTTP_${response.status}`,
      Array.isArray(body.message)
        ? body.message.join(". ")
        : (body.message ?? "Не удалось выполнить запрос"),
    );
  }
  if (response.status === 204) return undefined as T;
  return response.json() as Promise<T>;
}

export function apiRequest<T>(
  path: string,
  init: RequestInit = {},
): Promise<T> {
  return send<T>(path, init, false);
}

export function resetApiSession(): void {
  csrfToken = undefined;
  refreshPromise = undefined;
}
