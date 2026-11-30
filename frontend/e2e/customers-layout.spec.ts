import { expect, test, type Page, type Response } from "@playwright/test";

type UiView = "old" | "new";
type CustomerLayout = "tiles" | "table";
type Theme = "light" | "dark";
type CustomerRow = {
  id: number;
  name: string;
  inn: string;
  assigned_to_id: number | null;
  assigned_to_name: string | null;
  is_archived: boolean;
  can_open: boolean;
  loss_reason_name: string | null;
  logist_contact: string | null;
  logist_phone: string | null;
  logist_email: string | null;
  priority: number | null;
  stage_name: string | null;
  tags: { id: number; name: string; color: string }[];
};
type CustomerPage = { count: number; next: number | null; results: CustomerRow[] };

const ADMIN = { email: "playwright@crmdetroid.ru", password: "BrowserTest123!" };
const MANAGER = { email: "playwright-manager@crmdetroid.ru", password: "BrowserTest123!" };
const UI_VIEW_STORAGE_PREFIX = "crm.ui.";
const LAYOUT_STORAGE_PREFIX = "crm.customers.layout.";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;
const REFERENCE_HEIGHTS = [720, 680] as const;
const ACCESS_SEARCH = "Проверка доступа";
const MATRIX_SEARCH = "Матрица";
const OWN_ACTIVE = "Проверка доступа — своя активная";
const FOREIGN_ACTIVE = "Проверка доступа — чужая активная";
const OWN_LOST = "Проверка доступа — свой проигрыш";
const FOREIGN_LOST = "Проверка доступа — чужой проигрыш";
const UNASSIGNED = "Проверка доступа — без назначения";
const LONG_MATRIX_NAME =
  "Матрица длинная: ООО «Транспортная компания для проверки длинных названий, адаптивной вёрстки, переносов и отсутствия горизонтального расширения страницы»";

async function signIn(page: Page, credentials = ADMIN) {
  await page.goto("/login");
  await page.getByLabel("Email").fill(credentials.email);
  await page.locator('input[autocomplete="current-password"]').fill(credentials.password);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/$/);
}

async function setUiView(page: Page, view: UiView) {
  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const menu = page.getByRole("menu");
  const viewSwitch = menu.getByRole("switch", { name: "Новый вид" });
  const checked = view === "new" ? "true" : "false";
  if ((await viewSwitch.getAttribute("aria-checked")) !== checked) await viewSwitch.click();
  await expect(viewSwitch).toHaveAttribute("aria-checked", checked);
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await profileButton.click();

  const preference = await page.evaluate((prefix) => {
    const key = Object.keys(window.localStorage).find((candidate) =>
      new RegExp(`^${prefix}\\d+\\.v1$`).test(candidate),
    );
    return key ? [key, window.localStorage.getItem(key)] : null;
  }, UI_VIEW_STORAGE_PREFIX);
  expect(preference?.[1]).toBe(view);
}

async function setTheme(page: Page, theme: Theme) {
  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const menu = page.getByRole("menu");
  const themeSwitch = menu.getByRole("switch", { name: "Тёмный режим" });
  const checked = theme === "dark" ? "true" : "false";
  if ((await themeSwitch.getAttribute("aria-checked")) !== checked) await themeSwitch.click();
  await expect(themeSwitch).toHaveAttribute("aria-checked", checked);
  if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
  else await expect(page.locator("html")).not.toHaveClass(/dark/);
  await profileButton.click();
}

async function setLayout(page: Page, layout: CustomerLayout) {
  const group = page.getByRole("group", { name: "Представление клиентов" });
  const button = group.getByRole("button", { name: layout === "tiles" ? "Плитки" : "Таблица" });
  const storedLayout = await page.evaluate((prefix) => {
    const key = Object.keys(window.localStorage).find((candidate) =>
      new RegExp(`^${prefix}\\d+\\.v1$`).test(candidate),
    );
    return key ? window.localStorage.getItem(key) : null;
  }, LAYOUT_STORAGE_PREFIX);
  if ((await button.getAttribute("aria-pressed")) !== "true" || storedLayout !== layout) {
    await button.click();
  }
  await expect(button).toHaveAttribute("aria-pressed", "true");
  const other = group.getByRole("button", { name: layout === "tiles" ? "Таблица" : "Плитки" });
  await expect(other).toHaveAttribute("aria-pressed", "false");
  await expectLayoutPreference(page, layout);
}

async function expectLayoutPreference(page: Page, layout: CustomerLayout) {
  const preferences = await page.evaluate(
    ({ uiPrefix, layoutPrefix }) => {
      const uiKey = Object.keys(window.localStorage).find((key) =>
        new RegExp(`^${uiPrefix}\\d+\\.v1$`).test(key),
      );
      const userId = uiKey?.match(new RegExp(`^${uiPrefix}(\\d+)\\.v1$`))?.[1];
      return {
        uiValue: uiKey ? window.localStorage.getItem(uiKey) : null,
        layoutKey: userId ? `${layoutPrefix}${userId}.v1` : null,
        layoutValue: userId ? window.localStorage.getItem(`${layoutPrefix}${userId}.v1`) : null,
      };
    },
    { uiPrefix: UI_VIEW_STORAGE_PREFIX, layoutPrefix: LAYOUT_STORAGE_PREFIX },
  );
  expect(preferences.uiValue).toBe("new");
  expect(preferences.layoutKey).not.toBeNull();
  expect(preferences.layoutValue).toBe(layout);
}

function waitForCustomerResponse(
  page: Page,
  expected: Partial<Record<"page" | "page_size" | "search" | "archived", string | null>>,
): Promise<Response> {
  return page.waitForResponse((response) => {
    if (response.request().method() !== "GET") return false;
    const url = new URL(response.url());
    if (url.pathname !== "/api/v1/crm/customers") return false;
    return Object.entries(expected).every(([key, value]) =>
      value === null ? !url.searchParams.has(key) : url.searchParams.get(key) === value,
    );
  });
}

async function readCustomerPage(response: Response): Promise<CustomerPage> {
  expect(response.ok()).toBe(true);
  return (await response.json()) as CustomerPage;
}

function exactTextPattern(text: string): RegExp {
  const specialCharacters = ".*+?^${}()|[]\\";
  return new RegExp(
    Array.from(text, (character) =>
      specialCharacters.includes(character) ? `\\${character}` : character,
    ).join(""),
  );
}

async function expectPageWidth(page: Page, width: number) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
    x: window.scrollX,
  }));
  expect(dimensions.viewport).toBe(width);
  expect(dimensions.document, `document width at viewport ${width}`).toBeLessThanOrEqual(width + 1);
  expect(dimensions.body, `body width at viewport ${width}`).toBeLessThanOrEqual(width + 1);
  expect(dimensions.x).toBe(0);
}

async function customerStyleGeometry(page: Page, layout: CustomerLayout) {
  return page.evaluate(
    ({ currentLayout, longName }) => {
      const root = document.querySelector<HTMLElement>("[data-testid='customers-page-new']")!;
      const rootStyle = getComputedStyle(root);
      const probe = document.createElement("div");
      probe.style.position = "fixed";
      probe.style.visibility = "hidden";
      probe.style.width = "1px";
      probe.style.height = "1px";
      document.body.append(probe);
      probe.style.backgroundColor = "var(--nv-bg)";
      const pageColor = getComputedStyle(probe).backgroundColor;
      probe.style.backgroundColor = "var(--nv-surface)";
      const surfaceColor = getComputedStyle(probe).backgroundColor;
      probe.style.border = "1px solid var(--nv-line)";
      const lineColor = getComputedStyle(probe).borderTopColor;
      probe.style.color = "var(--nv-ink-2)";
      const expectedSecondaryTextColor = getComputedStyle(probe).color;
      const radius = getComputedStyle(document.documentElement).getPropertyValue("--nv-r-2").trim();
      probe.remove();

      const longTitle = Array.from(
        root.querySelectorAll<HTMLElement>(
          ".crm-customer-tile__name--new, .crm-customers-table__company-link",
        ),
      ).find((element) => element.textContent?.trim() === longName);
      const longTitleStyle = longTitle ? getComputedStyle(longTitle) : null;

      if (currentLayout === "tiles") {
        const card = root.querySelector<HTMLElement>(".crm-customer-tile--new")!;
        const mark = card.querySelector<HTMLElement>(".crm-customer-tile__mark--new")!;
        const cardStyle = getComputedStyle(card);
        const markRect = mark.getBoundingClientRect();
        return {
          page: {
            background: rootStyle.backgroundColor,
            expectedBackground: pageColor,
            width: root.getBoundingClientRect().width,
          },
          card: {
            background: cardStyle.backgroundColor,
            expectedBackground: surfaceColor,
            border: cardStyle.borderTopColor,
            expectedBorder: lineColor,
            radius: cardStyle.borderTopLeftRadius,
            expectedRadius: radius,
            markWidth: markRect.width,
            markHeight: markRect.height,
            markText: mark.textContent?.trim(),
            markIsHiddenFromAssistiveTech: mark.getAttribute("aria-hidden") === "true",
            containsPersonAvatar: Boolean(mark.querySelector(".nv-avatar")),
          },
          longTitle: longTitleStyle
            ? {
                display: longTitleStyle.display,
                lineClamp: longTitleStyle.getPropertyValue("-webkit-line-clamp"),
                overflow: longTitleStyle.overflow,
                width: longTitle!.getBoundingClientRect().width,
              }
            : null,
          table: null,
        };
      }

      const wrapper = root.querySelector<HTMLElement>(".crm-customers-table-wrap")!;
      const table = root.querySelector<HTMLElement>(".crm-customers-table")!;
      const innCell = root.querySelector<HTMLElement>(".crm-customers-table__inn")!;
      const stageCell = root.querySelector<HTMLElement>(".crm-customers-table__stage")!;
      const wrapperStyle = getComputedStyle(wrapper);
      return {
        page: {
          background: rootStyle.backgroundColor,
          expectedBackground: pageColor,
          width: root.getBoundingClientRect().width,
        },
        card: null,
        longTitle: longTitleStyle
          ? {
              display: longTitleStyle.display,
              textOverflow: longTitleStyle.textOverflow,
              whiteSpace: longTitleStyle.whiteSpace,
              overflow: longTitleStyle.overflow,
              width: longTitle!.getBoundingClientRect().width,
            }
          : null,
        table: {
          background: wrapperStyle.backgroundColor,
          expectedBackground: surfaceColor,
          border: wrapperStyle.borderTopColor,
          expectedBorder: lineColor,
          radius: wrapperStyle.borderTopLeftRadius,
          expectedRadius: radius,
          overflowX: wrapperStyle.overflowX,
          clientWidth: wrapper.clientWidth,
          scrollWidth: wrapper.scrollWidth,
          minWidth: getComputedStyle(table).minWidth,
          tabIndex: wrapper.tabIndex,
          innColor: getComputedStyle(innCell).color,
          stageColor: getComputedStyle(stageCell).color,
          expectedSecondaryTextColor,
        },
      };
    },
    { currentLayout: layout, longName: LONG_MATRIX_NAME },
  );
}

test("клиенты: начальный legacy, новый вид и плитки/таблица проходят браузерную матрицу", async ({
  page,
}) => {
  test.setTimeout(180_000);
  await signIn(page);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  expect(
    await page.evaluate(
      (prefix) => Object.keys(window.localStorage).some((key) => key.startsWith(prefix)),
      UI_VIEW_STORAGE_PREFIX,
    ),
  ).toBe(false);

  await setUiView(page, "new");
  await setTheme(page, "light");
  const initialRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: MATRIX_SEARCH,
    archived: null,
  });
  await page.goto(`/customers?search=${encodeURIComponent(MATRIX_SEARCH)}`);
  const matrixPage = await readCustomerPage(await initialRequest);
  expect(matrixPage.count).toBe(2);
  expect(matrixPage.results.some((customer) => customer.name === LONG_MATRIX_NAME)).toBe(true);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.getByRole("group", { name: "Фильтр по состоянию" })).toBeVisible();
  await expect(page.getByRole("button", { name: "Все", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Активные", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Проигранные", exact: true })).toBeVisible();
  const initialLayoutToggle = page.getByRole("group", { name: "Представление клиентов" });
  await expect(initialLayoutToggle.getByRole("button", { name: "Плитки" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(initialLayoutToggle.getByRole("button", { name: "Таблица" })).toHaveAttribute(
    "aria-pressed",
    "false",
  );
  expect(
    await page.evaluate(
      (prefix) =>
        Object.keys(window.localStorage).some((key) =>
          new RegExp(`^${prefix}\\d+\\.v1$`).test(key),
        ),
      LAYOUT_STORAGE_PREFIX,
    ),
  ).toBe(false);

  const themeBackgrounds: Record<Theme, string> = { light: "", dark: "" };
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const width of REFERENCE_WIDTHS) {
      for (const height of REFERENCE_HEIGHTS) {
        await page.setViewportSize({ width, height });
        for (const layout of ["tiles", "table"] as const) {
          await setLayout(page, layout);
          await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
          await expect(page.getByRole("textbox", { name: "Поиск" })).toBeVisible();
          await expect(page.getByRole("button", { name: "Плитки" })).toBeVisible();
          await expect(page.getByRole("button", { name: "Таблица" })).toBeVisible();
          await expect(page.getByText(LONG_MATRIX_NAME, { exact: true })).toBeVisible();
          for (const tag of [
            "Браузерный тег",
            "Тестовый тег номер два",
            "Тестовый тег номер три",
            "Тестовый тег номер четыре",
          ]) {
            const tagLabels = page.getByText(tag, { exact: true });
            await expect(tagLabels).toHaveCount(tag === "Браузерный тег" ? 2 : 1);
            await expect(tagLabels.first()).toBeVisible();
          }
          await expectPageWidth(page, width);

          const geometry = await customerStyleGeometry(page, layout);
          expect(geometry.page.background).toBe(geometry.page.expectedBackground);
          expect(geometry.page.width).toBeLessThanOrEqual(width + 1);
          expect(geometry.longTitle).not.toBeNull();
          if (themeBackgrounds[theme] === "") themeBackgrounds[theme] = geometry.page.background;

          if (layout === "tiles") {
            expect(geometry.card).not.toBeNull();
            expect(geometry.card!.background).toBe(geometry.card!.expectedBackground);
            expect(geometry.card!.border).toBe(geometry.card!.expectedBorder);
            expect(geometry.card!.radius).toBe(geometry.card!.expectedRadius);
            expect(geometry.card!.markWidth).toBe(40);
            expect(geometry.card!.markHeight).toBe(40);
            expect(geometry.card!.markText).toBe("МА");
            expect(geometry.card!.markIsHiddenFromAssistiveTech).toBe(true);
            expect(geometry.card!.containsPersonAvatar).toBe(false);
            expect(geometry.longTitle).toMatchObject({ lineClamp: "2", overflow: "hidden" });
            expect(geometry.longTitle!.width).toBeGreaterThan(0);
            await expect(page.locator(".crm-customers-tiles--new")).toBeVisible();
            await expect(page.locator(".crm-customers-table-wrap")).toHaveCount(0);
          } else {
            expect(geometry.table).not.toBeNull();
            expect(geometry.table!.background).toBe(geometry.table!.expectedBackground);
            expect(geometry.table!.border).toBe(geometry.table!.expectedBorder);
            expect(geometry.table!.radius).toBe(geometry.table!.expectedRadius);
            expect(geometry.table!.overflowX).toBe("auto");
            expect(geometry.table!.minWidth).toBe("1100px");
            expect(geometry.table!.tabIndex).toBe(0);
            expect(geometry.table!.innColor).toBe(geometry.table!.expectedSecondaryTextColor);
            expect(geometry.table!.stageColor).toBe(geometry.table!.expectedSecondaryTextColor);
            expect(geometry.longTitle).toMatchObject({
              textOverflow: "ellipsis",
              whiteSpace: "nowrap",
              overflow: "hidden",
            });
            expect(geometry.longTitle!.width).toBeGreaterThan(0);
            await expect(page.getByRole("region", { name: "Таблица клиентов" })).toBeVisible();
            await expect(page.locator(".crm-customers-table tbody tr")).toHaveCount(2);
            const tableRegion = page.getByRole("region", { name: "Таблица клиентов" });
            await tableRegion.focus();
            await expect(tableRegion).toBeFocused();
            if (width <= 1280) {
              expect(geometry.table!.scrollWidth).toBeGreaterThan(geometry.table!.clientWidth);
              await tableRegion.evaluate((element) => {
                element.scrollLeft = element.scrollWidth;
              });
              expect(await tableRegion.evaluate((element) => element.scrollLeft)).toBeGreaterThan(
                0,
              );
              await expectPageWidth(page, width);
              await tableRegion.evaluate((element) => {
                element.scrollLeft = 0;
              });
            }
          }
          expect(page.url()).toContain(`search=${encodeURIComponent(MATRIX_SEARCH)}`);
        }
      }
    }
  }
  expect(themeBackgrounds.light).not.toBe(themeBackgrounds.dark);

  await setUiView(page, "old");
  expect(
    await page.evaluate((prefix) => {
      const key = Object.keys(window.localStorage).find((candidate) =>
        new RegExp(`^${prefix}\\d+\\.v1$`).test(candidate),
      );
      return key ? window.localStorage.getItem(key) : null;
    }, LAYOUT_STORAGE_PREFIX),
  ).toBe("table");
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect(page.getByRole("combobox", { name: "Показывать клиентов" })).toBeVisible();
  await expect(page.getByRole("group", { name: "Представление клиентов" })).toHaveCount(0);
  await expect(page.locator("[data-testid='customers-page-new']")).toHaveCount(0);
  await expect(page.locator(".crm-customers-table-wrap, .crm-customer-tile--new")).toHaveCount(0);

  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    for (const width of REFERENCE_WIDTHS) {
      for (const height of REFERENCE_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
        await expect(page.getByRole("combobox", { name: "Показывать клиентов" })).toBeVisible();
        await expect(
          page.locator(".crm-customer-tile--new, .crm-customers-table-wrap"),
        ).toHaveCount(0);
        const legacyCard = page.getByRole("link", { name: exactTextPattern(LONG_MATRIX_NAME) });
        await expect(legacyCard).toBeVisible();
        const legacyCardStyle = await legacyCard
          .locator("div")
          .first()
          .evaluate((element) => ({
            borderRadius: getComputedStyle(element).borderTopLeftRadius,
            className: element.className,
          }));
        expect(legacyCardStyle.borderRadius).toBe("6px");
        expect(legacyCardStyle.className).not.toContain("crm-customer-tile--new");
        await expectPageWidth(page, width);
      }
    }
  }
});

test("клиенты: менеджер видит только доступное по can_open, поиск, фильтры и переходы используют CRM", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await signIn(page, MANAGER);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await setUiView(page, "new");

  const initialRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: null,
  });
  await page.goto(`/customers?search=${encodeURIComponent(ACCESS_SEARCH)}`);
  const all = await readCustomerPage(await initialRequest);
  expect(all.count).toBe(5);
  const ownActive = all.results.find((customer) => customer.name === OWN_ACTIVE)!;
  const foreignActive = all.results.find((customer) => customer.name === FOREIGN_ACTIVE)!;
  const ownLost = all.results.find((customer) => customer.name === OWN_LOST)!;
  const foreignLost = all.results.find((customer) => customer.name === FOREIGN_LOST)!;
  const unassigned = all.results.find((customer) => customer.name === UNASSIGNED)!;

  expect(ownActive).toMatchObject({
    can_open: true,
    is_archived: false,
    logist_contact: "КОНТАКТ СВОЕГО ЛИДА",
    priority: 2,
    stage_name: "Этап менеджера",
  });
  expect(foreignActive).toMatchObject({
    can_open: false,
    is_archived: false,
    assigned_to_name: "Ирина Коллега",
    logist_contact: null,
    logist_phone: null,
    logist_email: null,
    loss_reason_name: null,
    priority: null,
    stage_name: null,
    tags: [],
  });
  expect(ownLost).toMatchObject({
    can_open: true,
    is_archived: true,
    loss_reason_name: "Отказ — менеджер",
  });
  expect(foreignLost).toMatchObject({
    can_open: true,
    is_archived: true,
    loss_reason_name: "Отказ — коллега",
  });
  expect(unassigned).toMatchObject({
    can_open: false,
    assigned_to_id: null,
    assigned_to_name: null,
    logist_contact: null,
    priority: null,
    stage_name: null,
    tags: [],
  });

  for (const layout of ["tiles", "table"] as const) {
    await setLayout(page, layout);
    const foreignName = page.getByText(FOREIGN_ACTIVE, { exact: true });
    const unassignedName = page.getByText(UNASSIGNED, { exact: true });
    await expect(foreignName).toBeVisible();
    await expect(unassignedName).toBeVisible();
    await expect(page.getByLabel("Доступ к карточке закрыт")).toHaveCount(2);
    await expect(page.getByText("Не назначен", { exact: true })).toBeVisible();
    await expect(page.getByText("Браузерный тег", { exact: true })).toHaveCount(2);
    await expect(page.getByText("Тестовый тег номер два", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Тестовый тег номер три", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Тестовый тег номер четыре", { exact: true })).toHaveCount(1);
    await expect(page.getByText("Отказ — менеджер", { exact: true })).toBeVisible();
    await expect(page.getByText("Отказ — коллега", { exact: true })).toBeVisible();
    await expect(page.getByText("Ирина Коллега", { exact: true })).toHaveCount(2);
    await expect(page.getByLabel("Приоритет: 2 из 3")).toBeVisible();
    await expect(page.getByLabel("Приоритет: 3 из 3")).toBeVisible();
    await expect(page.getByRole("link", { name: exactTextPattern(OWN_ACTIVE) })).toHaveAttribute(
      "href",
      `/crm/leads/${ownActive.id}`,
    );
    await expect(page.getByRole("link", { name: exactTextPattern(OWN_LOST) })).toHaveAttribute(
      "href",
      `/crm/leads/${ownLost.id}`,
    );
    await expect(page.getByRole("link", { name: exactTextPattern(FOREIGN_LOST) })).toHaveAttribute(
      "href",
      `/crm/leads/${foreignLost.id}`,
    );
    await expect(page.getByRole("link", { name: exactTextPattern(FOREIGN_ACTIVE) })).toHaveCount(0);
    await expect(page.getByRole("link", { name: exactTextPattern(UNASSIGNED) })).toHaveCount(0);

    const lockedRecord =
      layout === "tiles"
        ? page.locator(".crm-customer-tile-link--new").filter({ hasText: FOREIGN_ACTIVE })
        : page.locator(".crm-customers-table tbody tr").filter({ hasText: FOREIGN_ACTIVE });
    const lockedMarkup = await lockedRecord.evaluate((element) => element.outerHTML);
    for (const secret of [
      "СЕКРЕТНЫЙ КОНТАКТ ЧУЖОГО ЛИДА",
      "+7 900 200-00-02",
      "secret-foreign@crmdetroid.ru",
      "СЕКРЕТНЫЙ ТЕГ",
      "Этап коллеги",
      "Приоритет",
    ]) {
      expect(lockedMarkup).not.toContain(secret);
    }
    const unassignedMarkup = await (
      layout === "tiles"
        ? page.locator(".crm-customer-tile-link--new").filter({ hasText: UNASSIGNED })
        : page.locator(".crm-customers-table tbody tr").filter({ hasText: UNASSIGNED })
    ).evaluate((element) => element.outerHTML);
    for (const secret of [
      "СЕКРЕТНЫЙ КОНТАКТ БЕЗ НАЗНАЧЕНИЯ",
      "+7 900 500-00-05",
      "unassigned-secret@crmdetroid.ru",
      "Приоритет",
    ]) {
      expect(unassignedMarkup).not.toContain(secret);
    }

    if (layout === "table") {
      const row = page.locator(".crm-customers-table tbody tr").filter({ hasText: FOREIGN_ACTIVE });
      await expect(row.locator("td").nth(3)).toHaveText("—");
      await expect(row.locator("td").nth(5)).toHaveText("—");
      await expect(row.locator("td").nth(6)).toHaveText("—");
    }
  }

  const activeRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: "false",
  });
  await page.getByRole("button", { name: "Активные", exact: true }).click();
  const active = await readCustomerPage(await activeRequest);
  expect(active.count).toBe(3);
  expect(new URL(page.url()).searchParams.get("view")).toBe("active");
  expect(new URL(page.url()).searchParams.get("search")).toBe(ACCESS_SEARCH);
  expect(active.results.every((customer) => !customer.is_archived)).toBe(true);
  await expect(page.getByText(OWN_ACTIVE, { exact: true })).toBeVisible();
  await expect(page.getByText(FOREIGN_ACTIVE, { exact: true })).toBeVisible();
  await expect(page.getByText(UNASSIGNED, { exact: true })).toBeVisible();
  await expect(page.getByText(OWN_LOST, { exact: true })).toHaveCount(0);

  const lostRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: "true",
  });
  await page.getByRole("button", { name: "Проигранные", exact: true }).click();
  const lost = await readCustomerPage(await lostRequest);
  expect(lost.count).toBe(2);
  expect(new URL(page.url()).searchParams.get("view")).toBe("lost");
  expect(new URL(page.url()).searchParams.get("search")).toBe(ACCESS_SEARCH);
  expect(lost.results.every((customer) => customer.is_archived && customer.can_open)).toBe(true);
  await expect(page.getByText(OWN_LOST, { exact: true })).toBeVisible();
  await expect(page.getByText(FOREIGN_LOST, { exact: true })).toBeVisible();
  await expect(page.getByText(FOREIGN_ACTIVE, { exact: true })).toHaveCount(0);

  await page.getByRole("button", { name: "Все", exact: true }).click();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers");
  expect(new URL(page.url()).searchParams.get("search")).toBe(ACCESS_SEARCH);
  await expect(page.getByText(FOREIGN_ACTIVE, { exact: true })).toBeVisible();
  expect(new URL(page.url()).searchParams.has("view")).toBe(false);

  const searchInput = page.getByRole("textbox", { name: "Поиск" });
  const secretContactSearch = "СЕКРЕТНЫЙ КОНТАКТ ЧУЖОГО ЛИДА";
  const contactSearchRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: secretContactSearch,
    archived: null,
  });
  await searchInput.fill(secretContactSearch);
  const contactSearch = await readCustomerPage(await contactSearchRequest);
  expect(contactSearch.count).toBe(0);
  expect(new URL(page.url()).searchParams.get("search")).toBe(secretContactSearch);
  await expect(page.getByText(FOREIGN_ACTIVE, { exact: true })).toHaveCount(0);

  await searchInput.fill(ACCESS_SEARCH);
  await expect.poll(() => new URL(page.url()).searchParams.get("search")).toBe(ACCESS_SEARCH);
  await expect(page.getByText(FOREIGN_ACTIVE, { exact: true })).toBeVisible();

  const ownLeadResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/v1/crm/leads/${ownActive.id}` && response.request().method() === "GET"
    );
  });
  await page.getByRole("link", { name: exactTextPattern(OWN_ACTIVE) }).click();
  expect((await ownLeadResponse).ok()).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/crm/leads/${ownActive.id}$`));
  await expect(page.getByRole("textbox", { name: "Название лида" })).toHaveValue(OWN_ACTIVE);
  await page.goBack();
  await expect.poll(() => new URL(page.url()).pathname).toBe("/customers");
  expect(new URL(page.url()).searchParams.get("search")).toBe(ACCESS_SEARCH);
  await expect(page.getByRole("group", { name: "Представление клиентов" })).toBeVisible();

  const foreignLostResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/v1/crm/leads/${foreignLost.id}` &&
      response.request().method() === "GET"
    );
  });
  await page.getByRole("link", { name: exactTextPattern(FOREIGN_LOST) }).click();
  expect((await foreignLostResponse).ok()).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/crm/leads/${foreignLost.id}$`));
  await expect(page.getByRole("textbox", { name: "Название лида" })).toHaveValue(FOREIGN_LOST);
});

test("клиенты: администратор открывает чужие активные и неназначенные лиды", async ({ page }) => {
  await signIn(page, ADMIN);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await setUiView(page, "new");

  const request = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: "false",
  });
  await page.goto(`/customers?search=${encodeURIComponent(ACCESS_SEARCH)}&view=active`);
  const active = await readCustomerPage(await request);
  expect(active.count).toBe(3);
  expect(active.results.every((customer) => customer.can_open)).toBe(true);
  const foreign = active.results.find((customer) => customer.name === FOREIGN_ACTIVE)!;
  const unassigned = active.results.find((customer) => customer.name === UNASSIGNED)!;
  expect(foreign).toMatchObject({ can_open: true, priority: 3, stage_name: "Этап коллеги" });
  expect(unassigned).toMatchObject({ can_open: true, assigned_to_id: null, priority: 2 });

  await setLayout(page, "table");
  await expect(page.getByRole("link", { name: exactTextPattern(FOREIGN_ACTIVE) })).toHaveAttribute(
    "href",
    `/crm/leads/${foreign.id}`,
  );
  await expect(page.getByRole("link", { name: exactTextPattern(UNASSIGNED) })).toHaveAttribute(
    "href",
    `/crm/leads/${unassigned.id}`,
  );
  await expect(page.getByLabel("Доступ к карточке закрыт")).toHaveCount(0);
  await expect(page.getByLabel("Приоритет: 3 из 3")).toBeVisible();

  const foreignLeadResponse = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return (
      url.pathname === `/api/v1/crm/leads/${foreign.id}` && response.request().method() === "GET"
    );
  });
  await page.getByRole("link", { name: exactTextPattern(FOREIGN_ACTIVE) }).click();
  expect((await foreignLeadResponse).ok()).toBe(true);
  await expect(page).toHaveURL(new RegExp(`/crm/leads/${foreign.id}$`));
  await expect(page.getByRole("textbox", { name: "Название лида" })).toHaveValue(FOREIGN_ACTIVE);
});

test("клиенты: вторая серверная страница и фильтр не смешиваются при переключении раскладки", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await signIn(page, ADMIN);
  await setUiView(page, "new");

  const firstRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: "Тестовый клиент",
    archived: "false",
  });
  await page.goto(
    "/customers?search=%D0%A2%D0%B5%D1%81%D1%82%D0%BE%D0%B2%D1%8B%D0%B9%20%D0%BA%D0%BB%D0%B8%D0%B5%D0%BD%D1%82&view=active",
  );
  const firstPage = await readCustomerPage(await firstRequest);
  expect(firstPage.count).toBe(161);
  expect(firstPage.results).toHaveLength(60);
  expect(firstPage.next).toBe(2);
  await expect(page.getByText("Тестовый клиент 161", { exact: false })).toBeVisible();
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toHaveCount(0);
  await expect(page.getByText("1-60 / 161")).toBeVisible();

  const nextRequest = waitForCustomerResponse(page, {
    page: "2",
    page_size: "60",
    search: "Тестовый клиент",
    archived: "false",
  });
  await page.getByRole("button", { name: "Показать ещё 60 из 161" }).click();
  const secondPage = await readCustomerPage(await nextRequest);
  expect(secondPage.count).toBe(161);
  expect(secondPage.results).toHaveLength(60);
  expect(secondPage.next).toBe(3);
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toBeVisible();
  await expect(page.getByText("1-120 / 161")).toBeVisible();

  let customerRequestCount = 0;
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/api/v1/crm/customers") customerRequestCount += 1;
  });
  const beforeLayoutSwitch = customerRequestCount;
  await setLayout(page, "table");
  await expect(page.locator(".crm-customers-table tbody tr")).toHaveCount(120);
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toBeVisible();
  await expect(page).toHaveURL(/view=active/);
  expect(new URL(page.url()).searchParams.get("search")).toBe("Тестовый клиент");
  await page.waitForTimeout(350);
  expect(customerRequestCount).toBe(beforeLayoutSwitch);

  const lostRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: "Тестовый клиент",
    archived: "true",
  });
  await page.getByRole("button", { name: "Проигранные", exact: true }).click();
  const lost = await readCustomerPage(await lostRequest);
  expect(lost.count).toBe(0);
  expect(new URL(page.url()).searchParams.get("view")).toBe("lost");
  expect(new URL(page.url()).searchParams.get("search")).toBe("Тестовый клиент");
  await expect(page.locator(".crm-customers-table tbody tr")).toHaveCount(0);
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toHaveCount(0);

  await page.getByRole("button", { name: "Активные", exact: true }).click();
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toBeVisible();
  await expect(page.locator(".crm-customers-table tbody tr")).toHaveCount(120);
  await expect(page.getByText("1-120 / 161")).toBeVisible();

  const allRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: "Тестовый клиент",
    archived: null,
  });
  await page.getByRole("button", { name: "Все", exact: true }).click();
  const unfiltered = await readCustomerPage(await allRequest);
  expect(unfiltered.count).toBe(161);
  expect(unfiltered.results).toHaveLength(60);
  expect(new URL(page.url()).searchParams.get("search")).toBe("Тестовый клиент");
  expect(new URL(page.url()).searchParams.has("view")).toBe(false);
  await expect(page.getByText("Тестовый клиент 101", { exact: false })).toHaveCount(0);
  await expect(page.getByText("1-60 / 161")).toBeVisible();
});

test("клиенты: перезагрузка сохраняет новый вид, таблицу, поиск и серверный фильтр", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  await setUiView(page, "new");

  const initialRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: "true",
  });
  await page.goto(`/customers?search=${encodeURIComponent(ACCESS_SEARCH)}&view=lost`);
  const initialPage = await readCustomerPage(await initialRequest);
  expect(initialPage.count).toBeGreaterThan(0);
  await setLayout(page, "table");
  await expect(page.getByRole("textbox", { name: "Поиск" })).toHaveValue(ACCESS_SEARCH);
  await expect(page.getByRole("button", { name: "Проигранные", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("region", { name: "Таблица клиентов" })).toBeVisible();

  const reloadRequest = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: ACCESS_SEARCH,
    archived: "true",
  });
  await page.reload();
  const reloadedPage = await readCustomerPage(await reloadRequest);
  expect(reloadedPage.count).toBe(initialPage.count);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page).toHaveURL(
    new RegExp(`/customers\\?search=${encodeURIComponent(ACCESS_SEARCH)}&view=lost`),
  );
  await expect(page.getByRole("textbox", { name: "Поиск" })).toHaveValue(ACCESS_SEARCH);
  await expect(page.getByRole("button", { name: "Таблица" })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("button", { name: "Проигранные", exact: true })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await expect(page.getByRole("region", { name: "Таблица клиентов" })).toBeVisible();
  await expect(page.getByText(initialPage.results[0]!.name, { exact: true })).toBeVisible();
  await expectLayoutPreference(page, "table");
});

test("клиенты: таблица прокручивается клавиатурой внутри региона без сдвига страницы", async ({
  page,
}) => {
  await signIn(page, ADMIN);
  await setUiView(page, "new");
  await page.setViewportSize({ width: 390, height: 720 });

  const request = waitForCustomerResponse(page, {
    page: "1",
    page_size: "60",
    search: MATRIX_SEARCH,
    archived: null,
  });
  await page.goto(`/customers?search=${encodeURIComponent(MATRIX_SEARCH)}`);
  expect((await readCustomerPage(await request)).count).toBe(2);
  await setLayout(page, "table");

  const tableButton = page
    .getByRole("group", { name: "Представление клиентов" })
    .getByRole("button", { name: "Таблица" });
  await tableButton.click();
  await expect(tableButton).toBeFocused();

  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Все", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Активные", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("button", { name: "Проигранные", exact: true })).toBeFocused();
  await page.keyboard.press("Tab");

  const tableRegion = page.getByRole("region", { name: "Таблица клиентов" });
  await expect(tableRegion).toBeFocused();
  await expect(tableRegion).toHaveCSS("outline-style", "solid");
  await expect(tableRegion).toHaveCSS("outline-width", "2px");
  const initialGeometry = await tableRegion.evaluate((element) => ({
    scrollLeft: element.scrollLeft,
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
  }));
  expect(initialGeometry.scrollLeft).toBe(0);
  expect(initialGeometry.scrollWidth).toBeGreaterThan(initialGeometry.clientWidth);

  await page.keyboard.press("ArrowRight");
  await expect.poll(() => tableRegion.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  const afterRight = await tableRegion.evaluate((element) => element.scrollLeft);
  await page.keyboard.press("ArrowLeft");
  await expect
    .poll(() => tableRegion.evaluate((element) => element.scrollLeft))
    .toBeLessThan(afterRight);
  await expectPageWidth(page, 390);
});
