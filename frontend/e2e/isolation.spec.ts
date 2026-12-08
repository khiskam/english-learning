import { expect, test, type Page } from "@playwright/test";

const password = "Learning-2026!";

async function signUp(page: Page, name: string) {
  const email = `${name.toLowerCase().replace(/\s+/g, "-")}-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Имя").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль", { exact: true }).fill(password);
  await page.getByLabel("Повторите пароль").fill(password);
  await page.getByRole("button", { name: "Зарегистрироваться" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Пароль").fill(password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(
    page.getByRole("heading", { name: /С возвращением,/ }),
  ).toBeVisible();
}

test("a second account cannot read another account deck or card, and sees separate history and statistics", async ({
  page,
}) => {
  await signUp(page, "Owner One");
  await page.getByRole("link", { name: "Мои колоды" }).click();
  await page.getByRole("button", { name: "Создать колоду" }).click();
  await page.getByLabel("Название").fill("Private deck");
  await page.getByLabel("Описание").fill("");
  await page.getByRole("button", { name: "Создать колоду" }).last().click();
  await page.getByRole("link", { name: "Private deck" }).click();
  await page.getByRole("button", { name: "Добавить карточку" }).click();
  await page.getByLabel("Слово или выражение").fill("confidential");
  await page.getByLabel("Перевод", { exact: true }).fill("конфиденциальный");
  await page
    .getByLabel("Пример на английском")
    .fill("This information is confidential.");
  await page.getByRole("button", { name: "Добавить карточку" }).last().click();
  await expect(
    page.locator('audio[aria-label="Прослушать: пример"]'),
  ).toBeVisible();
  const apiGet = (path: string) =>
    page.request.get(new URL(path, page.url()).toString());
  const decksResponse = await apiGet("/api/decks");
  const decks = (await decksResponse.json()) as Array<{ id: string }>;
  const deckId = decks[0]!.id;
  const cardsResponse = await apiGet(
    `/api/cards?deckId=${deckId}&page=1&pageSize=20`,
  );
  const cardPage = (await cardsResponse.json()) as {
    items: Array<{ id: string }>;
  };
  const cardId = cardPage.items[0]!.id;

  await page.getByRole("link", { name: "Начать повторение" }).click();
  await page.getByRole("button", { name: "Показать ответ" }).click();
  await page.getByRole("button", { name: "Хорошо" }).click();
  await expect(page.getByText("ответов: 1.", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Следующий шаг ещё не наступил" }),
  ).toBeVisible();

  await page.getByRole("button", { name: "Выйти" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Выйти", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await signUp(page, "Owner Two");
  expect((await apiGet(`/api/decks/${deckId}`)).status()).toBe(404);
  expect((await apiGet(`/api/cards/${cardId}`)).status()).toBe(404);
  expect((await apiGet(`/api/cards/${cardId}/audio`)).status()).toBe(404);
  const csrfToken = await page.evaluate(async () => {
    const response = await fetch("/api/auth/csrf", { credentials: "include" });
    return ((await response.json()) as { token: string }).token;
  });
  const forbiddenMutation = async (
    path: string,
    method: string,
    body?: object,
  ) =>
    page.evaluate(
      async ({ requestPath, requestMethod, requestBody, token }) => {
        const response = await fetch(requestPath, {
          method: requestMethod,
          credentials: "include",
          headers: {
            "x-csrf-token": token,
            ...(requestBody ? { "content-type": "application/json" } : {}),
          },
          ...(requestBody ? { body: JSON.stringify(requestBody) } : {}),
        });
        return response.status;
      },
      {
        requestPath: path,
        requestMethod: method,
        requestBody: body,
        token: csrfToken,
      },
    );
  expect(
    await forbiddenMutation(`/api/decks/${deckId}`, "PATCH", {
      name: "Stolen",
    }),
  ).toBe(404);
  expect(await forbiddenMutation(`/api/decks/${deckId}`, "DELETE")).toBe(404);
  expect(
    await forbiddenMutation(`/api/cards/${cardId}`, "PATCH", {
      word: "stolen",
    }),
  ).toBe(404);
  expect(await forbiddenMutation(`/api/cards/${cardId}`, "DELETE")).toBe(404);
  expect(
    await forbiddenMutation(`/api/cards/${cardId}/reviews`, "POST", {
      rating: "good",
      expectedVersion: 0,
      sessionId: "00000000-0000-4000-8000-000000000001",
    }),
  ).toBe(404);
  expect(
    await forbiddenMutation(`/api/cards/${cardId}/audio/generate`, "POST"),
  ).toBe(404);
  const history = await apiGet("/api/reviews/history?page=1&pageSize=20");
  expect((await history.json()).total).toBe(0);
  const statistics = await apiGet("/api/statistics");
  expect((await statistics.json()).deckCount).toBe(0);
});
