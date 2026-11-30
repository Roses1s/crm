import { expect, test, type Page } from "@playwright/test";

type UiView = "old" | "new";
const UI_VIEWS: readonly UiView[] = ["old", "new"];
const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";

async function selectUiView(page: Page, view: UiView) {
  // Сначала задаём предпочтение на origin приложения, до входа и монтирования Navbar.
  await page.goto("/login");
  await page.evaluate(({ key, selectedView }) => window.localStorage.setItem(key, selectedView), {
    key: UI_VIEW_STORAGE_KEY,
    selectedView: view,
  });
}

async function expectUiView(page: Page, view: UiView) {
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await expect
    .poll(() => page.evaluate((key) => window.localStorage.getItem(key), UI_VIEW_STORAGE_KEY))
    .toBe(view);
}

async function fillCredentials(page: Page) {
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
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
