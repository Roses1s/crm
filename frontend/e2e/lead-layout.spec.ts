import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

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
  const rawLead = (await leadResponse.json()) as Record<string, unknown>;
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

  return rawLead;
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

async function expectMenuInsideViewport(page: Page, menu: Locator) {
  const box = await menu.boundingBox();
  if (!box) throw new Error("Меню скрытых этапов не имеет видимой геометрии");
  const viewport = await page.evaluate(() => ({
    width: window.innerWidth,
    height: window.innerHeight,
  }));
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(viewport.width + 1);
  expect(box.y + box.height).toBeLessThanOrEqual(viewport.height + 1);
  expect(await menu.evaluate((element) => element.parentElement === document.body)).toBe(true);
}

async function expectMenuTracksAnchor(page: Page, menu: Locator, anchor: Locator) {
  await expect
    .poll(async () => {
      const menuBox = await menu.boundingBox();
      const anchorBox = await anchor.boundingBox();
      return menuBox && anchorBox
        ? Math.abs(menuBox.y - (anchorBox.y + anchorBox.height))
        : Number.POSITIVE_INFINITY;
    })
    .toBeLessThan(2);
  await expectMenuInsideViewport(page, menu);
}

test("меню скрытых этапов открывается, остаётся в окне и выбирает этап после прокрутки", async ({
  page,
}) => {
  const lead = await openNewLead(page);
  const selectedStages: number[] = [];
  const initialStageId = Number(lead.stage_id);
  const initialStageName = String(lead.stage_name);

  // Смены этапов получают успешный тестовый ответ: дополнительный этап есть
  // только в GET-фикстуре, а тестовая БД от выбора не меняется.
  await page.route(`**/api/v1/crm/leads/${LEAD_ID}`, async (route) => {
    if (route.request().method() !== "PATCH") {
      await route.fallback();
      return;
    }

    const payload = route.request().postDataJSON() as { stage_id: number };
    selectedStages.push(payload.stage_id);
    const stageName =
      payload.stage_id === 105
        ? "Тестовый этап 8"
        : payload.stage_id === initialStageId
          ? initialStageName
          : null;
    if (!stageName) throw new Error(`Неожиданный этап ${payload.stage_id}`);

    await route.fulfill({
      status: 200,
      json: {
        ...lead,
        stage_id: payload.stage_id,
        stage_name: stageName,
        updated_at: new Date(Date.now() + selectedStages.length * 1_000).toISOString(),
      },
    });
  });

  await page.setViewportSize({ width: 1568, height: 720 });
  await resetScrollPositions(page);
  const main = page.locator(".crm-lead-workspace--new > main");
  await main.evaluate((element) => {
    element.scrollTop = 220;
  });

  const nextStages = page.getByRole("button", { name: "Следующие этапы" });
  await expect(nextStages).toBeVisible();
  await nextStages.click();
  const desktopMenu = page.getByRole("group", { name: "Скрытые этапы" });
  await expect(desktopMenu).toBeVisible();
  await expectMenuInsideViewport(page, desktopMenu);
  await expectMenuTracksAnchor(page, desktopMenu, nextStages);

  // Прокручиваем вложенную колонку при открытом меню: оно остаётся выровнено
  // с кнопкой-якорем, а координаты остаются в пределах viewport.
  await main.evaluate((element) => {
    element.scrollTop = 320;
  });
  await expectMenuTracksAnchor(page, desktopMenu, nextStages);
  await desktopMenu.getByRole("button", { name: "Тестовый этап 8" }).click();
  await expect(desktopMenu).toHaveCount(0);
  await expect(page.locator('.crm-lead-stagebar button[aria-current="step"]')).toHaveText(
    "Тестовый этап 8",
  );
  await expect.poll(() => selectedStages).toEqual([105]);

  // На телефоне открываем «Предыдущие этапы»: выбранный скрытый этап
  // появляется в меню слева, несмотря на горизонтальную прокрутку полосы.
  await page.setViewportSize({ width: 390, height: 680 });
  await resetScrollPositions(page);
  const segments = page.locator(".crm-lead-stagebar__segments");
  await segments.evaluate((element) => {
    element.scrollLeft = 0;
  });
  const previousStages = page.getByRole("button", { name: "Предыдущие этапы" });
  await expect(previousStages).toBeVisible();
  await previousStages.click();
  const mobileMenu = page.getByRole("group", { name: "Скрытые этапы" });
  await expect(mobileMenu).toBeVisible();
  await expectMenuInsideViewport(page, mobileMenu);

  const triggerBox = await previousStages.boundingBox();
  if (!triggerBox) throw new Error("Не найдена мобильная кнопка скрытых этапов");
  const scrollBy = Math.min(32, Math.max(1, triggerBox.y - 12));
  await page.evaluate((delta) => window.scrollBy(0, delta), scrollBy);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(0);
  await expectMenuTracksAnchor(page, mobileMenu, previousStages);

  await mobileMenu.getByRole("button", { name: initialStageName, exact: true }).click();
  await expect(mobileMenu).toHaveCount(0);
  await expect(page.locator('.crm-lead-stagebar button[aria-current="step"]')).toHaveText(
    initialStageName,
  );
  await expect.poll(() => selectedStages).toEqual([105, initialStageId]);
});

test("быстрое создание заявки использует новый визуальный вариант без лишних запросов", async ({
  page,
}) => {
  await openNewLead(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/shipments") && request.method() !== "GET") {
      writes.push(`${request.method()} ${request.url()}`);
    }
  });

  await page.getByRole("button", { name: "Создать заявку" }).click();
  const dialog = page.getByRole("dialog", { name: "Новая заявка" });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveClass(/nv-modal-panel--crm-new/);
  await expect(dialog).toHaveClass(/crm-quick-shipment-modal/);
  await expect(dialog.locator("xpath=..")).toHaveClass(/nv-modal-backdrop--crm-new/);
  await expect(dialog.locator(".crm-quick-shipment--new")).toBeVisible();
  await expect(dialog.locator(".crm-token-field--new")).toHaveCount(2);
  await expect(dialog.getByRole("button", { name: "Отмена" })).toHaveAttribute(
    "data-nv-variant",
    "secondary",
  );

  for (const width of [1280, 390]) {
    await page.setViewportSize({ width, height: 720 });
    await expect(dialog).toBeVisible();
    // scrollWidth округляется до целого; как в проверке геометрии карточки,
    // допускаем 1 px, но сам диалог обязан оставаться внутри viewport.
    const horizontalOverflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    );
    expect(horizontalOverflow, `horizontal overflow at viewport ${width}`).toBeLessThanOrEqual(1);
    const dialogRight = await dialog.evaluate((element) => element.getBoundingClientRect().right);
    expect(dialogRight).toBeLessThanOrEqual(width);
  }

  await dialog.getByRole("button", { name: "Отмена" }).click();
  await expect(dialog).toHaveCount(0);
  expect(writes).toEqual([]);
});

test("постороннее окно администрирования сохраняет оформление без варианта CRM-диалога", async ({
  page,
}) => {
  await openNewLead(page); // загружает CSS карточки, включая правила для её модалок
  await page.goto("/admin/users");
  await expect(page.getByRole("heading", { name: "Пользователи" })).toBeVisible();
  await page.getByRole("button", { name: "Создать", exact: true }).click();

  const dialog = page.getByRole("dialog", { name: "Карточка сотрудника" });
  await expect(dialog).toBeVisible();
  await expect(dialog).not.toHaveClass(/nv-modal-panel--crm-new/);
  await expect(dialog.locator("xpath=..")).not.toHaveClass(/nv-modal-backdrop--crm-new/);
  await dialog
    .locator("input")
    .first()
    .evaluate(async (input) => {
      await Promise.all(
        input.getAnimations().map((animation) => animation.finished.catch(() => undefined)),
      );
    });

  const modalAppearance = () =>
    dialog.evaluate((panel) => {
      const panelStyle = getComputedStyle(panel);
      const backdropStyle = getComputedStyle(panel.parentElement!);
      return {
        panel: {
          borderColor: panelStyle.borderTopColor,
          borderWidth: panelStyle.borderTopWidth,
          borderStyle: panelStyle.borderTopStyle,
          borderRadius: {
            topLeft: panelStyle.borderTopLeftRadius,
            topRight: panelStyle.borderTopRightRadius,
            bottomLeft: panelStyle.borderBottomLeftRadius,
            bottomRight: panelStyle.borderBottomRightRadius,
          },
          background: panelStyle.backgroundColor,
          shadow: panelStyle.boxShadow,
          maxWidth: panelStyle.maxWidth,
          padding: panelStyle.padding,
        },
        backdrop: {
          padding: backdropStyle.padding,
          background: backdropStyle.backgroundColor,
          filter: backdropStyle.backdropFilter,
          alignment: backdropStyle.alignItems,
        },
      };
    });

  const expectedNewViewStyles = await page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.position = "fixed";
    probe.style.visibility = "hidden";
    document.body.append(probe);

    probe.style.border = "1px solid var(--nv-line)";
    const line = getComputedStyle(probe).borderTopColor;
    probe.style.backgroundColor = "var(--nv-surface)";
    const surface = getComputedStyle(probe).backgroundColor;
    probe.style.boxShadow = "var(--nv-shadow-lg)";
    const shadow = getComputedStyle(probe).boxShadow;
    probe.style.background = "color-mix(in srgb, var(--nv-ink) 42%, transparent)";
    const backdrop = getComputedStyle(probe).backgroundColor;
    probe.remove();

    return { line, surface, shadow, backdrop };
  });

  await page.setViewportSize({ width: 1280, height: 720 });
  const newViewAppearance = await modalAppearance();
  expect(newViewAppearance).toMatchObject({
    panel: {
      borderColor: expectedNewViewStyles.line,
      borderWidth: "1px",
      borderStyle: "solid",
      borderRadius: {
        topLeft: "18px",
        topRight: "18px",
        bottomLeft: "18px",
        bottomRight: "18px",
      },
      background: expectedNewViewStyles.surface,
      shadow: expectedNewViewStyles.shadow,
      maxWidth: "480px",
      padding: "16px",
    },
    backdrop: {
      padding: "24px",
      background: expectedNewViewStyles.backdrop,
      filter: "blur(4px)",
      alignment: "center",
    },
  });

  await page.locator("html").evaluate((root) => root.setAttribute("data-ui", "old"));
  const previousAppearance = await modalAppearance();
  await page.locator("html").evaluate((root) => root.setAttribute("data-ui", "new"));
  expect(newViewAppearance.panel).not.toEqual(previousAppearance.panel);
  expect(newViewAppearance.backdrop).not.toEqual(previousAppearance.backdrop);

  await page.setViewportSize({ width: 390, height: 680 });
  const mobileAppearance = await modalAppearance();
  expect(mobileAppearance.panel).toMatchObject({
    maxWidth: "100%",
    borderRadius: {
      topLeft: "18px",
      topRight: "18px",
      bottomLeft: "0px",
      bottomRight: "0px",
    },
  });
  expect(mobileAppearance.backdrop).toMatchObject({
    padding: "10px",
    background: expectedNewViewStyles.backdrop,
    filter: "blur(4px)",
    alignment: "flex-end",
  });
});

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
