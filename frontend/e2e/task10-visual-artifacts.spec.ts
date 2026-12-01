import { writeFile } from "node:fs/promises";

import { expect, test, type Page, type TestInfo } from "@playwright/test";

const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const DESIGN_REFERENCE_URL = process.env.DESIGN_REFERENCE_URL;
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

type UiView = "old" | "new";
type Theme = "light" | "dark";
type VisualBox = {
  width: number;
  height: number;
  background: string;
  gap: string;
  display: string;
  flexDirection: string;
};
type VisualMetrics = {
  viewport: { width: number; height: number };
  documentWidth: number;
  bodyWidth: number;
  shell: VisualBox | null;
  sidebar: VisualBox | null;
  topbar: VisualBox | null;
  board: VisualBox | null;
  column: VisualBox | null;
  card: VisualBox | null;
  heading: string;
  firstStage: string;
  theme: string;
};

async function ensureProfileMenu(page: Page, open: boolean) {
  const button = page.getByRole("button", { name: "Меню профиля" });
  await expect(button).toBeVisible();
  const expanded = (await button.getAttribute("aria-expanded")) === "true";
  if (expanded !== open) await button.click();
}

async function setProfileSwitch(page: Page, name: string, enabled: boolean) {
  await ensureProfileMenu(page, true);
  const control = page.getByRole("switch", { name });
  await expect(control).toBeVisible();
  if ((await control.getAttribute("aria-checked")) !== String(enabled)) await control.click();
  await expect(control).toHaveAttribute("aria-checked", String(enabled));
}

async function setReferenceTheme(page: Page, theme: Theme) {
  const root = page.locator("html");
  const current = await root.getAttribute("data-theme");
  if (current !== theme) {
    await page
      .getByRole("button", { name: current === "dark" ? "Светлая тема" : "Тёмная тема" })
      .click();
  }
  await expect(root).toHaveAttribute("data-theme", theme);
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
  assertNoOverflow = true,
  boardSelector?: string,
) {
  await page.evaluate(async (selector) => {
    await document.fonts.ready;
    window.scrollTo(0, 0);
    if (selector) {
      const board = document.querySelector<HTMLElement>(selector);
      const topbar = document.querySelector<HTMLElement>(".topbar");
      if (board) {
        const topbarHeight = topbar?.getBoundingClientRect().height ?? 0;
        window.scrollTo(0, Math.max(0, board.getBoundingClientRect().top - topbarHeight));
      }
    }
  }, boardSelector);
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    body: document.body.scrollWidth,
    document: document.documentElement.scrollWidth,
  }));
  if (assertNoOverflow) {
    expect(dimensions.document).toBeLessThanOrEqual(dimensions.viewport + 1);
    expect(dimensions.body).toBeLessThanOrEqual(dimensions.viewport + 1);
  }
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    fullPage: false,
    animations: "disabled",
    caret: "hide",
  });
}

async function readVisualMetrics(page: Page, reference: boolean): Promise<VisualMetrics> {
  return page.evaluate((isReference) => {
    const selectors = isReference
      ? {
          shell: ".app",
          sidebar: ".sidebar",
          topbar: ".topbar",
          board: ".board",
          column: ".col",
          card: ".lead-card",
          heading: ".topbar__title",
          stage: ".col__name",
        }
      : {
          shell: ".crm-app-shell",
          sidebar: ".nv-shell-sidebar",
          topbar: ".nv-control-panel__row",
          board: ".crm-kanban-renderer",
          column: ".crm-kanban-column",
          card: ".crm-lead-card",
          heading: ".nv-control-panel__title",
          stage: ".crm-kanban-stage-title__text",
        };
    const bounds = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
        background: style.backgroundColor,
        gap: style.columnGap,
        display: style.display,
        flexDirection: style.flexDirection,
      };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      shell: bounds(selectors.shell),
      sidebar: bounds(selectors.sidebar),
      topbar: bounds(selectors.topbar),
      board: bounds(selectors.board),
      column: bounds(selectors.column),
      card: bounds(selectors.card),
      heading: document.querySelector(selectors.heading)?.textContent?.trim() ?? "",
      firstStage: document.querySelector(selectors.stage)?.textContent?.trim() ?? "",
      theme: isReference
        ? (document.documentElement.dataset.theme ?? "light")
        : document.documentElement.classList.contains("dark")
          ? "dark"
          : "light",
    };
  }, reference);
}

test("артефакты и геометрическая сверка CRM с закреплённым макетом", async ({ page }, testInfo) => {
  test.skip(!DESIGN_REFERENCE_URL, "Сервер закреплённого макета настраивает browser job CI");
  test.setTimeout(240_000);

  // Сам переход /crm2 проходит настоящий RequireAuth и после входа оставляет
  // человека на живой /crm, выбрав его профильный вид.
  const externalFontRequests = new Set<string>();
  page.on("request", (request) => {
    const hostname = new URL(request.url()).hostname;
    if (hostname === "fonts.googleapis.com" || hostname === "fonts.gstatic.com") {
      externalFontRequests.add(request.url());
    }
  });

  await page.goto("/crm2");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/crm$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  await expect(page.locator(".crm-kanban-renderer")).toBeVisible();
  await expect(page.getByTestId("kanban-column-1")).toBeVisible();
  await expect(page.locator(".crm-lead-card").first()).toBeVisible();

  const referencePage = await page.context().newPage();
  // Оригинальный mock index.html подключает Google Fonts. Блокируем только
  // эти запросы на изолированной странице макета: браузерная сверка остаётся
  // воспроизводимой и не расширяет сетевые обращения приложения.
  await referencePage.route(/^https:\/\/fonts\.(?:googleapis\.com|gstatic\.com)\//, (route) =>
    route.abort(),
  );
  await referencePage.setViewportSize({ width: 1280, height: 900 });
  await referencePage.goto(`${DESIGN_REFERENCE_URL}/crm`);
  await expect(referencePage.locator(".app")).toBeVisible();
  await expect(referencePage.locator(".col").first()).toBeVisible();
  await expect(referencePage.locator(".lead-card").first()).toBeVisible();

  const report: {
    view: UiView;
    theme: Theme;
    metrics: { crm: VisualMetrics; reference?: VisualMetrics };
  }[] = [];

  for (const view of ["old", "new"] as const satisfies readonly UiView[]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setProfileSwitch(page, "Новый вид", view === "new");
    await ensureProfileMenu(page, false);
    await expect(page.locator("html")).toHaveAttribute("data-ui", view);
    await expect(page.locator(".crm-app-shell")).toHaveAttribute(
      "data-shell-mode",
      view === "new" ? "new" : "legacy",
    );

    for (const theme of ["light", "dark"] as const satisfies readonly Theme[]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setProfileSwitch(page, "Тёмный режим", theme === "dark");
      await ensureProfileMenu(page, false);
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      else await expect(page.locator("html")).not.toHaveClass(/dark/);

      if (view === "new") await setReferenceTheme(referencePage, theme);

      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await expect(page.getByTestId("kanban-column-1")).toBeVisible();
        await expect(page.locator(".crm-lead-card").first()).toBeVisible();
        const crmName = `crm-board-${view}-${theme}-${viewport.width}x${viewport.height}`;
        await capture(page, testInfo, crmName);

        if (view === "new") {
          await referencePage.setViewportSize(viewport);
          await expect(referencePage.locator(".col").first()).toBeVisible();
          await expect(referencePage.locator(".lead-card").first()).toBeVisible();
          const referenceName = `reference-board-${theme}-${viewport.width}x${viewport.height}`;
          await capture(referencePage, testInfo, referenceName, false, ".board");
          const crmMetrics = await readVisualMetrics(page, false);
          const referenceMetrics = await readVisualMetrics(referencePage, true);
          expect(crmMetrics.viewport).toEqual(referenceMetrics.viewport);
          expect(crmMetrics.theme).toBe(theme);
          expect(referenceMetrics.theme).toBe(theme);
          expect(crmMetrics.column?.width).toBe(258);
          expect(crmMetrics.card).not.toBeNull();
          expect(referenceMetrics.card).not.toBeNull();
          if (viewport.width > 900) {
            expect(crmMetrics.sidebar?.width).toBe(228);
            expect(referenceMetrics.sidebar?.width).toBe(228);
          } else {
            expect(crmMetrics.sidebar?.width).toBe(288);
            // compact.css is loaded after the reference's mobile shell rule and wins the cascade.
            expect(referenceMetrics.sidebar?.width).toBe(228);
          }
          if (viewport.width > 680) {
            // На широких экранах оба итоговых каскада используют колонку 258 px.
            expect(referenceMetrics.column?.width).toBe(258);
            expect(referenceMetrics.board?.display).toBe("grid");
          } else {
            // На телефоне макет складывает колонки в столбец, а принятая CRM
            // сохраняет горизонтальную ленту фиксированной ширины.
            expect(referenceMetrics.board?.display).toBe("flex");
            expect(referenceMetrics.board?.flexDirection).toBe("column");
          }
          expect(crmMetrics.board?.display).toBe("flex");
          expect(crmMetrics.board?.flexDirection).toBe("row");
          report.push({ view, theme, metrics: { crm: crmMetrics, reference: referenceMetrics } });
        } else {
          report.push({ view, theme, metrics: { crm: await readVisualMetrics(page, false) } });
        }
      }
    }
  }

  // Увеличение корневого размера шрифта — стресс-режим rem-зависимой
  // геометрии. Это отдельная браузерная симуляция, не заявление о ручном
  // просмотре системного zoom владельца.
  await page.setViewportSize({ width: 390, height: 680 });
  await referencePage.setViewportSize({ width: 390, height: 680 });
  await page.addStyleTag({ content: "html { font-size: 125% !important; }" });
  await referencePage.addStyleTag({ content: "html { font-size: 125% !important; }" });
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  const scaledCrm = "crm-board-new-dark-390x680-root-font-125";
  const scaledReference = "reference-board-dark-390x680-root-font-125";
  await capture(page, testInfo, scaledCrm);
  await capture(referencePage, testInfo, scaledReference, false, ".board");
  report.push({
    view: "new",
    theme: "dark",
    metrics: {
      crm: await readVisualMetrics(page, false),
      reference: await readVisualMetrics(referencePage, true),
    },
  });

  expect([...externalFontRequests]).toEqual([]);

  const reportPath = testInfo.outputPath("task10-visual-matrix.json");
  const reportBody = JSON.stringify(
    {
      designReference: "Roses1s/rebrand@e256bad819a456c07bc2b39baa459dde61288227",
      target: "Roses1s/crm current task 10 branch",
      comparison:
        "paired viewport screenshots and final computed geometry; no pixel-diff threshold",
      knownResponsiveDifference:
        "At widths <=680px the reference stacks board columns while the accepted CRM keeps a 258px horizontal lane. The final reference cascade keeps a 228px sidebar at widths <=900px, while CRM uses a 288px mobile drawer. Captured and reported without changing accepted task 2/3 behavior.",
      fontRequests: {
        crmGoogleFonts: [...externalFontRequests],
        referenceGoogleFonts: "blocked for offline deterministic capture",
      },
      textScale: "125% root font-size simulation; browser/system zoom still needs owner review",
      cases: report,
    },
    null,
    2,
  );
  await writeFile(reportPath, `${reportBody}\n`, "utf8");
  await testInfo.attach("task10-visual-matrix.json", {
    path: reportPath,
    contentType: "application/json",
  });
  await referencePage.close();
});
