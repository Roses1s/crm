import { expect, test, type Page } from "@playwright/test";

type UiView = "old" | "new";
const UI_VIEWS: readonly UiView[] = ["old", "new"];
const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const EMAIL = "playwright@crmdetroid.ru";
const MANAGER_EMAIL = "playwright-manager@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";

async function selectUiView(page: Page, view: UiView) {
  // Сначала задаём предпочтение на origin приложения, до входа и монтирования Navbar.
  await page.goto("/login");
  await page.evaluate(({ key, selectedView }) => window.localStorage.setItem(key, selectedView), {
    key: UI_VIEW_STORAGE_KEY,
    selectedView: view,
  });
}

async function expectUserUiView(page: Page, userId: number, view: UiView) {
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await expect
    .poll(() => page.evaluate((id) => window.localStorage.getItem(`crm.ui.${id}.v1`), userId))
    .toBe(view);
}

async function expectUiView(page: Page, view: UiView) {
  await expectUserUiView(page, 1, view);
}

async function fillCredentials(page: Page, email = EMAIL) {
  await page.getByLabel("Email").fill(email);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
}

async function ensureProfileMenu(page: Page, open: boolean) {
  const button = page.getByRole("button", { name: "Меню профиля" });
  await expect(button).toBeVisible();
  if (((await button.getAttribute("aria-expanded")) === "true") !== open) await button.click();
}

async function signIn(page: Page, view: UiView) {
  await page.goto("/login");
  await fillCredentials(page);
  await expect(page).toHaveURL(/\/$/);
  await expectUiView(page, view);
}

for (const view of UI_VIEWS) {
  test.describe(`Навигация в режиме «${view}»`, () => {
    test.beforeEach(async ({ page }) => {
      await selectUiView(page, view);
    });

    test("защищённый адрес после входа возвращает на исходный маршрут", async ({ page }) => {
      await page.goto("/crm");
      await expect(page).toHaveURL(/\/login$/);

      // Не открываем /login повторно: LoginPage должна сохранить location.state.from.
      await fillCredentials(page);

      await expect(page).toHaveURL(/\/crm$/);
      await expectUiView(page, view);
      // На первой странице канбана 20 лидов; 001 загружается отдельной страницей.
      await expect(
        page.getByTestId("kanban-column-1").getByRole("heading", {
          name: /^Тестовый клиент 021/,
        }),
      ).toBeVisible();
    });

    test("лаунчер, вложенный маршрут /admin и неизвестный адрес", async ({ page }) => {
      await signIn(page, view);
      await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
      await expect(page.getByRole("link", { name: /^Администрирование/ })).toBeVisible();

      // У /admin нет собственной страницы: корневой маршрут должен открыть users.
      await page.goto("/admin");
      await expect(page).toHaveURL(/\/admin\/users$/);
      await expectUiView(page, view);
      await expect(page.getByRole("heading", { name: "Пользователи" })).toBeVisible();

      await page.goto("/this-route-does-not-exist");
      await expect(page).toHaveURL(/\/$/);
      await expectUiView(page, view);
      await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
    });
  });
}

test("обычный вход без предпочтения остаётся в legacy и вид переключается в обе стороны", async ({
  page,
}) => {
  await page.goto("/login");
  await fillCredentials(page);

  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect
    .poll(() => page.evaluate((key) => window.localStorage.getItem(key), UI_VIEW_STORAGE_KEY))
    .toBeNull();

  await page.goto("/crm");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");
  await page.getByRole("button", { name: "Меню профиля" }).click();
  const viewSwitch = page.getByRole("switch", { name: "Новый вид" });
  await expect(viewSwitch).toHaveAttribute("aria-checked", "false");
  await viewSwitch.click();
  await expectUiView(page, "new");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  await viewSwitch.click();
  await expectUiView(page, "old");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");

  await ensureProfileMenu(page, true);
  await page.getByRole("button", { name: "Выйти" }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("heading", { name: "CRM Детроид" })).toBeVisible();
});

test("защищённый /crm2 после входа открывает настоящую CRM с сохранённым отбором", async ({
  page,
}) => {
  const entry = `/crm2?search=${encodeURIComponent("Проверка доступа")}&view=list&board=3`;
  await page.goto("/login");
  await page.evaluate((key) => window.localStorage.setItem(key, "old"), UI_VIEW_STORAGE_KEY);
  await page.goto(entry);
  await expect(page).toHaveURL(/\/login$/);

  await fillCredentials(page);
  await expect(page).toHaveURL((url) => {
    return (
      url.pathname === "/crm" &&
      url.searchParams.get("search") === "Проверка доступа" &&
      url.searchParams.get("view") === "list" &&
      url.searchParams.get("board") === "3"
    );
  });
  await expectUiView(page, "new");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  await expect(page.getByText("Проверка доступа — чужая активная", { exact: true })).toBeVisible();

  // Перезагрузка работает уже на настоящем маршруте и восстанавливает выбор.
  await page.reload();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/crm" && url.searchParams.get("board") === "3",
  );
  await expectUiView(page, "new");
  await expect(page.getByText("Проверка доступа — чужая активная", { exact: true })).toBeVisible();

  // Повторный явный вход не оставляет /crm2 в истории и не запускает цикл.
  await page.goto("/crm");
  await expect(page).toHaveURL(/\/crm$/);
  await page.goto(entry);
  await expect(page).toHaveURL(
    (url) => url.pathname === "/crm" && url.searchParams.get("board") === "3",
  );
  await page.goBack();
  await expect(page).toHaveURL((url) => url.pathname === "/crm" && !url.searchParams.has("board"));
  await expect(page).not.toHaveURL(/\/crm2/);
  await page.goForward();
  await expect(page).toHaveURL(
    (url) => url.pathname === "/crm" && url.searchParams.get("board") === "3",
  );

  // Возврат к рабочему старому виду остаётся доступен в меню профиля.
  await page.getByRole("button", { name: "Меню профиля" }).click();
  await page.getByRole("switch", { name: "Новый вид" }).click();
  await expectUiView(page, "old");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");
});

test("менеджер открывает /crm2, но board не расширяет права на чужие данные", async ({ page }) => {
  await page.goto("/login");
  await page.evaluate(
    ({ adminKey, managerKey }) => {
      window.localStorage.setItem(adminKey, "new");
      window.localStorage.setItem(managerKey, "old");
    },
    { adminKey: "crm.ui.1.v1", managerKey: "crm.ui.2.v1" },
  );
  await fillCredentials(page, MANAGER_EMAIL);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
  await expectUserUiView(page, 2, "old");

  const entry = `/crm2?search=${encodeURIComponent("Проверка доступа")}&view=list&board=3`;
  const leadRequest = page.waitForRequest((request) => {
    const url = new URL(request.url());
    return (
      url.pathname === "/api/v1/crm/leads" && url.searchParams.get("search") === "Проверка доступа"
    );
  });
  await page.goto(entry);
  await expect(page).toHaveURL(
    (url) => url.pathname === "/crm" && url.searchParams.get("board") === "3",
  );
  await expectUserUiView(page, 2, "new");
  await expect(page.getByText("Проверка доступа — своя активная", { exact: true })).toBeVisible();
  await expect(page.getByText("Проверка доступа — чужая активная", { exact: true })).toHaveCount(0);
  await expect(page.getByText("СЕКРЕТНЫЙ КОНТАКТ ЧУЖОГО ЛИДА")).toHaveCount(0);
  await expect(page.getByText("Доска сотрудника:")).toHaveCount(0);

  const request = new URL((await leadRequest).url());
  expect(request.searchParams.get("assigned_to")).toBeNull();
  expect(request.searchParams.get("board")).toBeNull();
  expect(await page.evaluate(() => window.localStorage.getItem("crm.ui.1.v1"))).toBe("new");
  expect(await page.evaluate(() => window.localStorage.getItem("crm.ui.2.v1"))).toBe("new");
});

test("новая оболочка сохраняет сворачивание и удерживает фокус в мобильном меню", async ({
  page,
}) => {
  await selectUiView(page, "new");
  await signIn(page, "new");
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/crm");

  const primaryNavigation = page.getByRole("navigation", { name: "Основные разделы" });
  await expect(primaryNavigation).toBeVisible();
  await expect(page.getByRole("link", { name: "CRM", exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
  await expect(page.locator(".nv-control-panel")).toHaveCount(1);
  await expect(
    page.locator(".nv-control-panel").getByRole("button", { name: "Новый" }),
  ).toHaveCount(1);

  await page.getByRole("button", { name: "Свернуть меню" }).click();
  const sidebar = page.locator(".nv-shell-sidebar");
  await expect(sidebar).toHaveAttribute("data-collapsed", "true");
  await expect(sidebar).toHaveCSS("width", "68px");
  await expect(sidebar.locator(".nv-shell-brand__copy")).toHaveCSS("display", "none");
  await expect
    .poll(() => page.evaluate((key) => window.localStorage.getItem(key), "crm.sidebar.1.v1"))
    .toBe("collapsed");

  await page.reload();
  await expect(page.locator(".nv-shell-sidebar")).toHaveAttribute("data-collapsed", "true");
  await page.setViewportSize({ width: 390, height: 844 });
  const openMenu = page.getByRole("button", { name: "Открыть меню" });
  await openMenu.click();
  const drawer = page.getByRole("dialog", { name: "Навигация CRM" });
  await expect(drawer).toHaveAttribute("aria-modal", "true");
  const brandLink = drawer.locator(".nv-shell-brand__link");
  const lastNavigationLink = drawer
    .getByRole("navigation", { name: "Основные разделы" })
    .getByRole("link")
    .last();
  await expect(brandLink).toBeFocused();

  await page.keyboard.press("Shift+Tab");
  await expect(lastNavigationLink).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(brandLink).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(drawer).not.toBeVisible();
  await expect(openMenu).toBeFocused();
});

test("переключение вида не теряет черновик новой карточки и сохраняет защиту перехода", async ({
  page,
}) => {
  await selectUiView(page, "old");
  await signIn(page, "old");
  await page.goto("/crm/leads/new");
  await expectUiView(page, "old");

  const draft = "Черновик остаётся после переключения вида";
  const name = page.getByRole("textbox", { name: "Название лида" });
  await name.fill(draft);

  await page.getByRole("button", { name: "Меню профиля" }).click();
  await page.getByRole("switch", { name: "Новый вид" }).click();
  await expectUiView(page, "new");
  await expect(name).toHaveValue(draft);

  await page
    .getByRole("navigation", { name: "Хлебные крошки" })
    .getByRole("link", { name: "Лиды" })
    .click();
  const dialog = page.getByRole("dialog", { name: "Несохранённые изменения" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveClass(/nv-modal-panel--crm-new/);
  await expect(dialog.locator("..")).toHaveClass(/nv-modal-backdrop--crm-new/);
  await expect(name).toHaveValue(draft);
  await dialog.getByRole("button", { name: "Остаться" }).click();

  await expect(page).toHaveURL(/\/crm\/leads\/new$/);
  await expect(name).toHaveValue(draft);
  await expectUiView(page, "new");
});
