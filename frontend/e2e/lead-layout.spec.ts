import { expect, test, type Page, type Route } from "@playwright/test";

const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;
const REFERENCE_HEIGHTS = [720, 680] as const;
const LEAD_ID = 161;

async function normalizeSqliteTimestamps(route: Route) {
  const response = await route.fetch();
  const payload: unknown = await response.json();

  function normalize(value: unknown): unknown {
    if (Array.isArray(value)) return value.map(normalize);
    if (!value || typeof value !== "object") return value;

    return Object.fromEntries(
      Object.entries(value).map(([key, entry]) => {
        if (
          key.endsWith("_at") &&
          typeof entry === "string" &&
          !/(?:Z|[+-]\d{2}:\d{2})$/i.test(entry)
        ) {
          return [key, `${entry}Z`];
        }
        return [key, normalize(entry)];
      }),
    );
  }

  await route.fulfill({ response, json: normalize(payload) });
}

async function openNewLead(page: Page) {
  await page.goto("/login");
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
    key: UI_VIEW_STORAGE_KEY,
    value: "new",
  });

  // SQLite возвращает DateTime без timezone. API-схемы намеренно требуют
  // часовой пояс; только для локального SQLite-прогона нормализуем тестовый
  // GET-ответ. PostgreSQL в CI уже возвращает offset, поэтому его тело не меняется.
  await page.route(`**/api/v1/crm/leads/${LEAD_ID}`, normalizeSqliteTimestamps);
  await page.route(`**/api/v1/leads/${LEAD_ID}/shipments`, normalizeSqliteTimestamps);

  // У тестовой карточки два реальных этапа. Добавляем только в ответ чтения
  // для проверки «…» и счётчика; база тестов не меняется.
  await page.route("**/api/v1/crm/stages", async (route) => {
    const response = await route.fetch();
    const stages = (await response.json()) as {
      id: number;
      name: string;
      sequence: number;
      color: string;
    }[];
    const extended = [
      ...stages,
      ...Array.from({ length: 6 }, (_, index) => ({
        id: 100 + index,
        name: `Тестовый этап ${index + 3}`,
        sequence: index + 3,
        color: "blue",
      })),
    ];
    await route.fulfill({ response, json: extended });
  });

  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");

  const leadResponsePromise = page.waitForResponse(
    (response) =>
      new URL(response.url()).pathname === `/api/v1/crm/leads/${LEAD_ID}` &&
      response.request().method() === "GET",
  );
  await page.goto(`/crm/leads/${LEAD_ID}`);
  const leadResponse = await leadResponsePromise;
  expect(leadResponse.ok()).toBe(true);
  const rawLead = await leadResponse.json();
  expect(rawLead).toMatchObject({ id: LEAD_ID, name: "Тестовый клиент 161" });
  await expect(page.locator(".crm-lead-workspace--new")).toBeVisible();
  const leadTitle = page.getByRole("textbox", { name: "Название лида" });
  await expect(leadTitle).toHaveValue("Тестовый клиент 161");
  await leadTitle.fill("Временное имя теста");
  await expect(page.getByText("Не сохранено", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Отменить", exact: true }).click();
  await expect(leadTitle).toHaveValue("Тестовый клиент 161");
  await expect(page.locator(".crm-lead-chatter--new")).toBeVisible();
  await expect(
    page.locator('.crm-lead-stagebar__segment[data-overflow="after"] > button'),
  ).toHaveAttribute("title", "Следующие этапы (2)");

  // Длинный текст — только геометрическая фикстура DOM. API и тестовая БД
  // остаются без изменений; она даёт обоим скролл-контейнерам реальный overflow.
  await page.evaluate(() => {
    const sheet = document.querySelector<HTMLElement>(".crm-lead-form-sheet--new");
    const timeline = document.querySelector<HTMLElement>(".crm-lead-chatter--new > div:last-child");
    if (!sheet || !timeline) throw new Error("Не найдены колонки карточки лида");

    const formFixture = document.createElement("div");
    formFixture.dataset.layoutFixture = "form-scroll";
    formFixture.setAttribute("aria-hidden", "true");
    formFixture.style.height = "720px";
    sheet.append(formFixture);

    for (let index = 0; index < 32; index += 1) {
      const entry = document.createElement("div");
      entry.dataset.layoutFixture = "timeline-scroll";
      entry.setAttribute("aria-hidden", "true");
      entry.style.height = "44px";
      entry.textContent = `Тестовая запись ${index + 1}`;
      timeline.append(entry);
    }
  });
}

async function resetScrollPositions(page: Page) {
  await page.evaluate(() => {
    window.scrollTo(0, 0);
    const main = document.querySelector<HTMLElement>(".crm-lead-form-column--new");
    const timeline = document.querySelector<HTMLElement>(".crm-lead-chatter--new > div:last-child");
    if (main) main.scrollTop = 0;
    if (timeline) timeline.scrollTop = 0;
  });
}

test("карточка лида сохраняет геометрию, прокрутку и доступность в контрольных viewport", async ({
  page,
}) => {
  await openNewLead(page);

  const workspace = page.locator(".crm-lead-workspace--new");
  const stagebar = page.locator(".crm-lead-stagebar");
  const editor = page.getByRole("textbox", { name: "Текст внутреннего примечания" });

  for (const width of REFERENCE_WIDTHS) {
    for (const height of REFERENCE_HEIGHTS) {
      await page.setViewportSize({ width, height });
      await resetScrollPositions(page);
      await expect(workspace).toBeVisible();
      await expect(stagebar).toBeVisible();
      await expect(page.getByRole("textbox", { name: "Название лида" })).toBeVisible();

      const geometry = await page.evaluate(() => {
        const root = document.querySelector<HTMLElement>(".crm-lead-workspace--new")!;
        const form = document.querySelector<HTMLElement>(".crm-lead-form-column--new")!;
        const feed = document.querySelector<HTMLElement>(".crm-lead-chatter-column--new")!;
        const editor = document.querySelector<HTMLElement>(
          '.crm-lead-chatter--new textarea[aria-label="Текст внутреннего примечания"]',
        )!;
        const rootBox = root.getBoundingClientRect();
        const formBox = form.getBoundingClientRect();
        const feedBox = feed.getBoundingClientRect();
        return {
          rootWidth: rootBox.width,
          rootHeight: rootBox.height,
          formTop: formBox.top,
          formBottom: formBox.bottom,
          feedTop: feedBox.top,
          feedWidth: feedBox.width,
          feedHeight: feedBox.height,
          formOverflow: getComputedStyle(form).overflowY,
          documentHeight: document.documentElement.scrollHeight,
          viewportHeight: window.innerHeight,
          editorExists: Boolean(editor),
          horizontalOverflow: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      expect(
        geometry.horizontalOverflow,
        `horizontal overflow at ${width}x${height}`,
      ).toBeLessThanOrEqual(1);
      expect(geometry.editorExists).toBe(true);

      if (width > 1240) {
        expect(Math.abs(geometry.feedWidth / geometry.rootWidth - 0.375)).toBeLessThan(0.005);
        expect(geometry.feedTop).toBeLessThan(geometry.formBottom);
        expect(geometry.feedTop).toBeLessThanOrEqual(geometry.formTop + 1);

        if (height >= 700) {
          expect(geometry.rootHeight).toBeCloseTo(height - 64 - 84, 0);
          expect(geometry.formOverflow).toBe("auto");
          const scrollState = await page.evaluate(() => {
            const form = document.querySelector<HTMLElement>(".crm-lead-form-column--new")!;
            const formBoxTop = form.getBoundingClientRect().top;
            const stage = document.querySelector<HTMLElement>(".crm-lead-stagebar")!;
            const stageTop = stage.getBoundingClientRect().top;
            const timeline = document.querySelector<HTMLElement>(
              ".crm-lead-chatter--new > div:last-child",
            )!;
            const initialTimelineScroll = timeline.scrollTop;
            form.scrollTop = 180;
            const stageTopAfterFormScroll = stage.getBoundingClientRect().top;
            const formScroll = form.scrollTop;
            const timelineAfterFormScroll = timeline.scrollTop;
            timeline.scrollTop = 100;
            return {
              formScroll,
              formBoxTop,
              stageTop,
              stageTopAfterFormScroll,
              initialTimelineScroll,
              timelineAfterFormScroll,
              timelineScroll: timeline.scrollTop,
              formAfterTimelineScroll: form.scrollTop,
              timelineCanScroll: timeline.scrollHeight > timeline.clientHeight,
            };
          });
          expect(scrollState.formScroll).toBeGreaterThan(0);
          expect(scrollState.timelineCanScroll).toBe(true);
          expect(scrollState.stageTopAfterFormScroll).toBeCloseTo(scrollState.stageTop, 0);
          expect(scrollState.timelineAfterFormScroll).toBe(scrollState.initialTimelineScroll);
          expect(scrollState.timelineScroll).toBeGreaterThan(0);
          expect(scrollState.formAfterTimelineScroll).toBe(scrollState.formScroll);
        } else {
          expect(geometry.formOverflow).toBe("visible");
          expect(geometry.documentHeight).toBeGreaterThan(geometry.viewportHeight);
        }
      } else {
        expect(geometry.feedTop).toBeGreaterThanOrEqual(geometry.formBottom - 1);
        expect(geometry.feedWidth).toBeCloseTo(geometry.rootWidth, 0);
        expect(geometry.feedHeight).toBeCloseTo(width <= 680 ? height * 0.72 : 560, 0);
        expect(geometry.formOverflow).toBe("visible");
        expect(geometry.documentHeight).toBeGreaterThan(geometry.viewportHeight);

        await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
        await expect(editor).toBeVisible();
        await expect(page.getByRole("button", { name: "Лог", exact: true })).toBeVisible();
      }
    }
  }
});
