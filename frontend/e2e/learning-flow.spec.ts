import { expect, test } from "@playwright/test";

const password = "Learning-2026!";

async function registerAndSignIn(page: import("@playwright/test").Page) {
  const email = `learner-${Date.now()}-${Math.random().toString(16).slice(2)}@example.test`;
  await page.goto("/register");
  await page.getByLabel("Имя").fill("Test Learner");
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
  return email;
}

test("register, create audio card, study, see persisted statistics and logout", async ({
  page,
}) => {
  await registerAndSignIn(page);
  await page.getByRole("link", { name: "Мои колоды" }).click();
  await page.getByRole("button", { name: "Создать колоду" }).click();
  await page.getByLabel("Название").fill("Travel English");
  await page.getByLabel("Описание").fill("Words for a trip");
  await page.getByRole("button", { name: "Создать колоду" }).last().click();
  await page.getByRole("link", { name: "Travel English" }).click();
  await page.getByRole("button", { name: "Добавить карточку" }).click();
  await page.getByLabel("Слово или выражение").fill("journey");
  await page.getByLabel("Перевод", { exact: true }).fill("путешествие");
  await page
    .getByLabel("Пример на английском")
    .fill("The journey was long but pleasant.");
  await page
    .getByLabel("Перевод примера")
    .fill("Путешествие было долгим, но приятным.");
  await page.getByRole("button", { name: "Добавить карточку" }).last().click();
  await expect(
    page.locator('audio[aria-label="Прослушать: пример"]'),
  ).toBeVisible();

  await page.getByRole("link", { name: "Начать повторение" }).click();
  await expect(page.getByRole("heading", { name: "journey" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Хорошо" })).toHaveCount(0);
  await page.getByRole("button", { name: "Показать ответ" }).click();
  await page.getByRole("button", { name: "Показать перевод" }).click();
  await expect(page.getByText("путешествие", { exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Хорошо" })).toContainText(
    "<10 минут",
  );
  await page.getByRole("button", { name: "Хорошо" }).click();
  await expect(page.getByText("ответов: 1.", { exact: false })).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Следующий шаг ещё не наступил" }),
  ).toBeVisible();
  await expect(page.getByRole("heading", { name: "journey" })).toHaveCount(0);
  await page
    .getByRole("main")
    .getByRole("link", { name: "Статистика" })
    .click();
  await expect(page.getByRole("heading", { name: "Статистика" })).toBeVisible();
  await expect(page.getByText("Повторений сегодня")).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "Статистика" })).toBeVisible();
  await expect(page.getByText("1 повторений")).toBeVisible();
  await page.getByRole("button", { name: "Выйти" }).click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Выйти", exact: true })
    .click();
  await expect(page).toHaveURL(/\/login$/);
  await page.goto("/statistics");
  await expect(page).toHaveURL(/\/login$/);
});
