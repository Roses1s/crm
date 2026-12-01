import { expect, test, type Page } from "@playwright/test";

type UiView = "old" | "new";
type Theme = "light" | "dark";
type UserRole = "admin" | "manager";

type BrowserUser = { id: number; email: string; role: UserRole };

const PASSWORD = "BrowserTest123!";
const USERS: Record<UserRole, BrowserUser> = {
  admin: { id: 1, email: "playwright@crmdetroid.ru", role: "admin" },
  manager: { id: 2, email: "playwright-manager@crmdetroid.ru", role: "manager" },
};
const PREVIEW_TITLES = [
  "Счета клиентам",
  "Счета поставщикам",
  "Банк",
  "Наличные",
  "Разные операции",
] as const;
const PREVIEW_CAPTIONS = [
  "Выставление и оплата",
  "Перевозчики и подрядчики",
  "Выписки и сверка",
  "Касса",
  "Корректировки",
] as const;
const VIEWPORTS = [
  { width: 1568, height: 720 },
  { width: 1568, height: 680 },
  { width: 1280, height: 720 },
  { width: 1280, height: 680 },
  { width: 1240, height: 720 },
  { width: 1240, height: 680 },
  { width: 900, height: 720 },
  { width: 900, height: 680 },
  { width: 680, height: 720 },
  { width: 680, height: 680 },
  { width: 390, height: 720 },
  { width: 390, height: 680 },
] as const;

// Контрольные цвета старого вида, принятые на базе № 9: 7703385c4b32258aaa458351f05079d0c8cdfb61.
const ACCEPTED_LEGACY_COLORS: Record<Theme, Record<string, string>> = {
  light: {
    background: "rgb(247, 246, 248)",
    text: "rgb(41, 37, 42)",
    surface: "rgb(255, 255, 255)",
    border: "rgb(236, 233, 237)",
    muted: "rgb(124, 116, 125)",
  },
  dark: {
    background: "rgb(27, 29, 38)",
    text: "rgb(228, 228, 230)",
    surface: "rgb(38, 42, 54)",
    border: "rgb(52, 55, 68)",
    muted: "rgb(154, 154, 160)",
  },
};

const NEW_VIEW_COLORS: Record<Theme, Record<string, string>> = {
  light: {
    background: "rgb(247, 246, 251)",
    surface: "rgb(255, 255, 255)",
    line: "rgb(236, 234, 244)",
    strongLine: "rgb(221, 216, 238)",
    ink: "rgb(23, 22, 44)",
    secondaryInk: "rgb(110, 107, 133)",
    mutedInk: "rgb(163, 160, 181)",
    iconTile: "rgb(244, 242, 251)",
    warning: "rgb(217, 119, 6)",
    warningSoft: "rgb(255, 243, 224)",
  },
  dark: {
    background: "rgb(15, 16, 23)",
    surface: "rgb(23, 25, 35)",
    line: "rgb(38, 42, 59)",
    strongLine: "rgb(51, 56, 80)",
    ink: "rgb(238, 236, 248)",
    secondaryInk: "rgb(168, 164, 190)",
    mutedInk: "rgb(122, 118, 146)",
    iconTile: "rgb(33, 36, 51)",
    warning: "rgb(240, 180, 91)",
    warningSoft: "rgb(42, 34, 19)",
  },
};

async function fillCredentials(page: Page, user: BrowserUser) {
  await page.getByLabel("Email").fill(user.email);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
}

async function signIn(page: Page, role: UserRole) {
  await page.goto("/login");
  await fillCredentials(page, USERS[role]);
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
}

async function setUiView(page: Page, role: UserRole, view: UiView) {
  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const menu = page.getByRole("menu");
  const viewSwitch = menu.getByRole("switch", { name: "Новый вид" });
  const expected = view === "new" ? "true" : "false";
  if ((await viewSwitch.getAttribute("aria-checked")) !== expected) {
    await viewSwitch.click();
    await expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), `crm.ui.${USERS[role].id}.v1`))
      .toBe(view);
  }
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await expect(page.locator(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    view === "new" ? "new" : "legacy",
  );
  if (await menu.isVisible()) await page.getByRole("button", { name: "Меню профиля" }).click();
  await expect(menu).not.toBeVisible();
}

async function setTheme(page: Page, theme: Theme) {
  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const menu = page.getByRole("menu");
  const themeSwitch = menu.getByRole("switch", { name: "Тёмный режим" });
  const expected = theme === "dark" ? "true" : "false";
  if ((await themeSwitch.getAttribute("aria-checked")) !== expected) await themeSwitch.click();
  await expect(themeSwitch).toHaveAttribute("aria-checked", expected);
  if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
  else await expect(page.locator("html")).not.toHaveClass(/dark/);
  if (await menu.isVisible()) await page.getByRole("button", { name: "Меню профиля" }).click();
  await expect(menu).not.toBeVisible();
}

async function waitForCssTransitions(page: Page) {
  await page.evaluate(async () => {
    const transitions = document
      .getAnimations()
      .filter(
        (animation) => "transitionProperty" in animation && animation.playState !== "finished",
      );
    await Promise.all(transitions.map((animation) => animation.finished.catch(() => undefined)));
  });
}

async function expectNoPageOverflow(page: Page, width: number) {
  const sizes = await page.evaluate(() => ({
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(sizes.document, `ширина документа при viewport ${width}px`).toBeLessThanOrEqual(width + 1);
  expect(sizes.body, `ширина body при viewport ${width}px`).toBeLessThanOrEqual(width + 1);
}

async function expectAccountingColumns(page: Page, width: number, expectedColumns: number) {
  const actualColumns = await page.locator(".accounting-new-view__grid").evaluate((grid) => {
    const columnStarts: number[] = [];
    for (const preview of grid.querySelectorAll<HTMLElement>("[data-accounting-preview]")) {
      const left = preview.getBoundingClientRect().left;
      if (!columnStarts.some((start) => Math.abs(start - left) < 1)) columnStarts.push(left);
    }
    return columnStarts.length;
  });
  expect(actualColumns, `число колонок бухгалтерии при ширине ${width}px`).toBe(expectedColumns);
}

async function expectNoClippedText(page: Page, view: UiView) {
  const selectors =
    view === "new"
      ? [
          ".accounting-new-view__notice-title",
          ".accounting-new-view__notice-description",
          ".accounting-new-view__preview-title",
          ".accounting-new-view__preview-caption",
        ]
      : [
          "[data-accounting-page] h1",
          "[data-accounting-page] p",
          '[data-accounting-page] [class*="text-[13px]"]',
        ];
  const clipped = await page.evaluate((textSelectors) => {
    const elements = textSelectors.flatMap((selector) =>
      Array.from(document.querySelectorAll<HTMLElement>(selector)),
    );
    return elements
      .filter((element) => element.scrollWidth > element.clientWidth + 1)
      .map((element) => element.textContent?.trim() ?? element.className);
  }, selectors);
  expect(clipped, `обрезанный текст в режиме ${view}`).toEqual([]);
}

async function expectNewViewStyles(page: Page, theme: Theme) {
  const measured = await page.evaluate(() => {
    const accountingPage = document.querySelector<HTMLElement>("[data-accounting-page]");
    const commonCard = document.querySelector<HTMLElement>(".accounting-new-view__card");
    const notice = document.querySelector<HTMLElement>(".accounting-new-view__notice");
    const noticeTitle = document.querySelector<HTMLElement>(".accounting-new-view__notice-title");
    const description = document.querySelector<HTMLElement>(
      ".accounting-new-view__notice-description",
    );
    const noticeIcon = document.querySelector<HTMLElement>(".accounting-new-view__notice-icon");
    const noticeSvg = noticeIcon?.querySelector<SVGElement>("svg");
    const grid = document.querySelector<HTMLElement>(".accounting-new-view__grid");
    const preview = document.querySelector<HTMLElement>(".accounting-new-view__preview");
    const previewTitle = document.querySelector<HTMLElement>(".accounting-new-view__preview-title");
    const previewIcon = document.querySelector<HTMLElement>(".accounting-new-view__preview-icon");
    const previewSvg = previewIcon?.querySelector<SVGElement>("svg");
    if (
      !accountingPage ||
      !commonCard ||
      !notice ||
      !noticeTitle ||
      !description ||
      !noticeIcon ||
      !noticeSvg ||
      !grid ||
      !preview ||
      !previewTitle ||
      !previewIcon ||
      !previewSvg
    ) {
      throw new Error("На странице не найдены элементы нового вида бухгалтерии");
    }
    const style = (element: Element) => getComputedStyle(element);
    return {
      pageBackground: style(accountingPage).backgroundColor,
      pageText: style(accountingPage).color,
      commonCardCount: document.querySelectorAll(".accounting-new-view__card").length,
      commonCardContainsNotice: notice.parentElement === commonCard,
      commonCardContainsGrid: grid.parentElement === commonCard,
      commonCardBackground: style(commonCard).backgroundColor,
      commonCardBorder: style(commonCard).borderTopColor,
      commonCardRadius: style(commonCard).borderTopLeftRadius,
      commonCardPadding: style(commonCard).padding,
      commonCardShadow: style(commonCard).boxShadow !== "none",
      noticeBackground: style(notice).backgroundColor,
      noticeBorderWidth: style(notice).borderTopWidth,
      noticePadding: style(notice).padding,
      noticeShadow: style(notice).boxShadow,
      noticeTitleColor: style(noticeTitle).color,
      descriptionColor: style(description).color,
      noticeIconBackground: style(noticeIcon).backgroundColor,
      noticeIconColor: style(noticeIcon).color,
      noticeIconSize: [style(noticeIcon).width, style(noticeIcon).height],
      noticeSvgSize: [style(noticeSvg).width, style(noticeSvg).height],
      gridDisplay: style(grid).display,
      gridGap: style(grid).columnGap,
      previewBackground: style(preview).backgroundColor,
      previewBorder: style(preview).borderTopColor,
      previewRadius: style(preview).borderTopLeftRadius,
      previewTitleColor: style(previewTitle).color,
      previewIconBackground: style(previewIcon).backgroundColor,
      previewIconColor: style(previewIcon).color,
      previewIconSize: [style(previewIcon).width, style(previewIcon).height],
      previewSvgSize: [style(previewSvg).width, style(previewSvg).height],
      previewTopRule: getComputedStyle(preview, "::before").backgroundColor,
    };
  });
  const expected = NEW_VIEW_COLORS[theme];
  expect(measured).toEqual({
    pageBackground: expected.background,
    pageText: expected.ink,
    commonCardCount: 1,
    commonCardContainsNotice: true,
    commonCardContainsGrid: true,
    commonCardBackground: expected.surface,
    commonCardBorder: expected.line,
    commonCardRadius: "12px",
    commonCardPadding: "24px",
    commonCardShadow: true,
    noticeBackground: "rgba(0, 0, 0, 0)",
    noticeBorderWidth: "0px",
    noticePadding: "0px",
    noticeShadow: "none",
    noticeTitleColor: expected.ink,
    descriptionColor: expected.secondaryInk,
    noticeIconBackground: expected.warningSoft,
    noticeIconColor: expected.warning,
    noticeIconSize: ["30px", "30px"],
    noticeSvgSize: ["15px", "15px"],
    gridDisplay: "grid",
    gridGap: "10px",
    previewBackground: expected.surface,
    previewBorder: expected.line,
    previewRadius: "12px",
    previewTitleColor: expected.mutedInk,
    previewIconBackground: expected.iconTile,
    previewIconColor: expected.mutedInk,
    previewIconSize: ["30px", "30px"],
    previewSvgSize: ["15px", "15px"],
    previewTopRule: expected.strongLine,
  });
}

async function expectAcceptedLegacyView(page: Page, theme: Theme) {
  const measured = await page.evaluate(() => {
    const accountingPage = document.querySelector<HTMLElement>("[data-accounting-page]");
    const description = document.querySelector<HTMLElement>("[data-accounting-page] p");
    const card = document.querySelector<HTMLElement>(
      "[data-accounting-page] [class*='bg-odoo-surface']",
    );
    if (!accountingPage || !description || !card) {
      throw new Error("На странице не найдены контрольные элементы бухгалтерии legacy");
    }
    return {
      background: getComputedStyle(accountingPage).backgroundColor,
      text: getComputedStyle(accountingPage).color,
      surface: getComputedStyle(card).backgroundColor,
      border: getComputedStyle(card).borderTopColor,
      muted: getComputedStyle(description).color,
    };
  });
  expect(measured).toEqual(ACCEPTED_LEGACY_COLORS[theme]);
  await expect(page.locator("[data-accounting-page] h1")).toHaveText("Бухгалтерия");
  await expect(page.locator("[data-accounting-page] p")).toHaveText(
    "Раздел в разработке — скоро здесь появятся счета, банк и кассовые операции",
  );
  await expect(page.locator("[data-accounting-preview]")).toHaveCount(0);
  await expect(page.locator(".accounting-new-view")).toHaveCount(0);
  await expect(page.locator(".nv-control-panel--new-only")).toBeHidden();
}

async function expectAllPreviewsReachableByScrolling(page: Page) {
  const previewSection = page.getByRole("region", {
    name: "Предварительный обзор разделов бухгалтерии",
  });
  await expect(previewSection.getByRole("article")).toHaveCount(5);
  for (const [index, title] of PREVIEW_TITLES.entries()) {
    const article = page.getByRole("article", { name: title });
    await article.scrollIntoViewIfNeeded();
    await expect(article).toBeInViewport();
    await expect(article.getByRole("heading", { level: 2, name: title })).toBeVisible();
    await expect(article.getByText(PREVIEW_CAPTIONS[index])).toBeVisible();
    expect(await article.getAttribute("tabindex")).toBeNull();
    expect(await article.evaluate((element) => element.closest('[aria-hidden="true"]'))).toBeNull();
    expect(
      await article.evaluate(
        (element) =>
          element.querySelectorAll("a, button, input, select, textarea, [tabindex]").length,
      ),
    ).toBe(0);
  }
  expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
}

for (const role of ["manager", "admin"] as const) {
  test(`${role}: прямой URL, навигация, перезагрузка и история браузера`, async ({ page }) => {
    await signIn(page, role);
    await page.goto("/accounting");
    await expect(page).toHaveURL(/\/accounting$/);
    await expect(page.getByRole("heading", { name: "Бухгалтерия" })).toBeVisible();
    await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");

    await page.reload();
    await expect(page).toHaveURL(/\/accounting$/);
    await expect(page.getByRole("heading", { name: "Бухгалтерия" })).toBeVisible();

    await setUiView(page, role, "new");
    await expect(page.getByRole("heading", { name: "Раздел в разработке" })).toBeVisible();
    const primaryNavigation = page.getByRole("navigation", { name: "Основные разделы" });
    await expect(primaryNavigation.getByRole("link", { name: "Бухгалтерия" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    if (role === "admin") {
      await expect(
        primaryNavigation.getByRole("link", { name: "Администрирование" }),
      ).toBeVisible();
    } else {
      await expect(primaryNavigation.getByRole("link", { name: "Администрирование" })).toHaveCount(
        0,
      );
    }
    await expect(page.locator(".nv-control-panel")).toHaveCount(1);
    await expect(page.locator(".nv-control-panel__title")).toHaveText("Бухгалтерия");

    await page.goto("/crm");
    await expect(page.getByRole("navigation", { name: "Основные разделы" })).toBeVisible();
    await page
      .getByRole("navigation", { name: "Основные разделы" })
      .getByRole("link", { name: "Бухгалтерия" })
      .click();
    await expect(page).toHaveURL(/\/accounting$/);
    await expect(page.getByRole("heading", { name: "Раздел в разработке" })).toBeVisible();

    await page.goBack();
    await expect(page).toHaveURL(/\/crm$/);
    await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
    await page.goForward();
    await expect(page).toHaveURL(/\/accounting$/);
    await expect(page.getByRole("heading", { name: "Раздел в разработке" })).toBeVisible();

    await page.reload();
    await expect(page).toHaveURL(/\/accounting$/);
    await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
    await expect(page.getByRole("heading", { name: "Раздел в разработке" })).toBeVisible();
  });
}

test("RequireAuth возвращает неавторизованного пользователя к исходной бухгалтерии", async ({
  page,
}) => {
  await page.goto("/accounting");
  await expect(page).toHaveURL(/\/login$/);
  await fillCredentials(page, USERS.manager);
  await expect(page).toHaveURL(/\/accounting$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect(page.getByRole("heading", { name: "Бухгалтерия" })).toBeVisible();
});

test("темы, контроль legacy и адаптивная геометрия превью", async ({ page }) => {
  test.setTimeout(120_000);
  const accountingApiRequests: string[] = [];
  page.on("request", (request) => {
    const url = new URL(request.url());
    if (
      url.pathname.startsWith("/api/v1/") &&
      /(?:accounting|invoices|bank|cash|billing)/i.test(url.pathname)
    ) {
      accountingApiRequests.push(`${request.method()} ${url.pathname}`);
    }
  });

  await signIn(page, "admin");
  await page.goto("/accounting");

  for (const view of ["old", "new"] as const) {
    await page.setViewportSize({ width: 1568, height: 720 });
    await setUiView(page, "admin", view);
    for (const theme of ["light", "dark"] as const) {
      await page.setViewportSize({ width: 1568, height: 720 });
      await setTheme(page, theme);
      await waitForCssTransitions(page);
      if (view === "new") await expectNewViewStyles(page, theme);
      else await expectAcceptedLegacyView(page, theme);

      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoPageOverflow(page, viewport.width);
        await expectNoClippedText(page, view);
        if (view === "new" && viewport.width <= 900) {
          await expectAccountingColumns(page, viewport.width, viewport.width <= 680 ? 1 : 2);
        }

        const contentBounds = await page.locator("[data-accounting-page]").evaluate((element) => {
          const rect = element.getBoundingClientRect();
          return { left: rect.left, right: rect.right, width: rect.width };
        });
        expect(contentBounds.left).toBeGreaterThanOrEqual(0);
        expect(contentBounds.right).toBeLessThanOrEqual(viewport.width + 1);
        expect(contentBounds.width).toBeGreaterThan(0);
      }

      if (view === "new") {
        // Дополнительная короткая высота гарантирует реальную прокрутку на телефоне.
        await page.setViewportSize({ width: 390, height: 320 });
        await page.evaluate(() => window.scrollTo(0, 0));
        await expectNoPageOverflow(page, 390);
        await expectNoClippedText(page, view);
        await expectAllPreviewsReachableByScrolling(page);
      }
    }
  }

  expect(accountingApiRequests).toEqual([]);
});
