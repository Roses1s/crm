import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;
const REFERENCE_HEIGHTS = [720, 680] as const;
const LEAD_ID = 161;
type Theme = "light" | "dark";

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

async function expectResponsivePageWidth(page: Page, width: number) {
  const dimensions = await page.evaluate(() => {
    const overflowingElements = Array.from(document.querySelectorAll<HTMLElement>("body *"))
      .flatMap((element) => {
        const rect = element.getBoundingClientRect();
        if (rect.width === 0 || rect.right <= window.innerWidth + 1) return [];
        const style = getComputedStyle(element);
        return [
          {
            tag: element.tagName.toLowerCase(),
            id: element.id,
            className: element.className,
            left: Math.round(rect.left),
            right: Math.round(rect.right),
            width: Math.round(rect.width),
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            position: style.position,
            display: style.display,
            visibility: style.visibility,
            overflowX: style.overflowX,
            text: element.textContent?.replace(/\s+/g, " ").trim().slice(0, 70),
          },
        ];
      })
      .sort((a, b) => b.right - a.right)
      .slice(0, 12);
    return {
      viewport: window.innerWidth,
      document: document.documentElement.scrollWidth,
      body: document.body.scrollWidth,
      overflowingElements,
    };
  });
  expect(dimensions.viewport).toBe(width);
  expect(
    dimensions.document,
    `document width at viewport ${width}; overflowing elements: ${JSON.stringify(dimensions.overflowingElements)}`,
  ).toBeLessThanOrEqual(width + 1);
  expect(dimensions.body, `body width at viewport ${width}`).toBeLessThanOrEqual(width + 1);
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
  if (await menu.isVisible()) await profileButton.click();
}

async function expectDialogContentFits(dialog: Locator, width: number, height: number) {
  const geometry = await dialog.evaluate((panel) => {
    const rect = panel.getBoundingClientRect();
    const backdropStyle = getComputedStyle(panel.parentElement!);
    const panelStyle = getComputedStyle(panel);
    const content = Array.from(
      panel.querySelectorAll<HTMLElement>("label, input, button, [role='alert']"),
    )
      .filter((element) => !element.hidden)
      .map((element) => {
        const box = element.getBoundingClientRect();
        return {
          left: box.left,
          top: box.top,
          right: box.right,
          bottom: box.bottom,
          width: box.width,
          height: box.height,
        };
      });
    return {
      panel: {
        left: rect.left,
        top: rect.top,
        right: rect.right,
        bottom: rect.bottom,
        width: rect.width,
        height: rect.height,
        background: panelStyle.backgroundColor,
        borderColor: panelStyle.borderTopColor,
        borderWidth: panelStyle.borderTopWidth,
        borderRadius: {
          topLeft: panelStyle.borderTopLeftRadius,
          topRight: panelStyle.borderTopRightRadius,
          bottomLeft: panelStyle.borderBottomLeftRadius,
          bottomRight: panelStyle.borderBottomRightRadius,
        },
        shadow: panelStyle.boxShadow,
      },
      backdrop: {
        padding: backdropStyle.padding,
        background: backdropStyle.backgroundColor,
        filter: backdropStyle.backdropFilter,
        alignment: backdropStyle.alignItems,
      },
      content,
    };
  });

  expect(geometry.panel.left).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.panel.top).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.panel.right).toBeLessThanOrEqual(width + 0.5);
  expect(geometry.panel.bottom).toBeLessThanOrEqual(height + 0.5);
  expect(geometry.panel.width).toBeGreaterThan(0);
  expect(geometry.panel.height).toBeGreaterThan(0);
  for (const element of geometry.content) {
    expect(element.width).toBeGreaterThan(0);
    expect(element.height).toBeGreaterThan(0);
    expect(element.left).toBeGreaterThanOrEqual(geometry.panel.left - 1);
    expect(element.top).toBeGreaterThanOrEqual(geometry.panel.top - 1);
    expect(element.right).toBeLessThanOrEqual(geometry.panel.right + 1);
    expect(element.bottom).toBeLessThanOrEqual(geometry.panel.bottom + 1);
  }
  return geometry;
}

async function quickDialogThemeTokens(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.position = "fixed";
    probe.style.visibility = "hidden";
    document.body.append(probe);

    probe.style.border = "1px solid var(--nv-line)";
    const line = getComputedStyle(probe).borderTopColor;
    probe.style.backgroundColor = "var(--nv-surface)";
    const surface = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--nv-surface-2)";
    const surface2 = getComputedStyle(probe).backgroundColor;
    probe.style.color = "var(--nv-ink)";
    const ink = getComputedStyle(probe).color;
    probe.style.color = "var(--nv-ink-2)";
    const ink2 = getComputedStyle(probe).color;
    probe.style.color = "var(--nv-danger)";
    const danger = getComputedStyle(probe).color;
    probe.style.borderRadius = "var(--nv-r-3)";
    const radius3 = getComputedStyle(probe).borderTopLeftRadius;
    probe.style.boxShadow = "var(--nv-shadow-lg)";
    const shadow = getComputedStyle(probe).boxShadow;
    probe.style.background = "color-mix(in srgb, var(--nv-ink) 42%, transparent)";
    const overlay = getComputedStyle(probe).backgroundColor;
    probe.style.background = "var(--nv-grad)";
    const gradient = getComputedStyle(probe).backgroundImage;
    probe.style.boxShadow = "var(--nv-shadow-accent)";
    const accentShadow = getComputedStyle(probe).boxShadow;
    probe.remove();

    return {
      line,
      surface,
      surface2,
      ink,
      ink2,
      danger,
      radius3,
      shadow,
      overlay,
      gradient,
      accentShadow,
    };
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

test("быстрое создание заявки: границы, доступность, ошибки и темы на контрольных размерах", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await openNewLead(page);
  await page.setViewportSize({ width: 1280, height: 720 });

  const posts: Record<string, unknown>[] = [];
  await page.route("**/api/v1/shipments", async (route) => {
    if (route.request().method() !== "POST") {
      await route.fallback();
      return;
    }
    posts.push(route.request().postDataJSON() as Record<string, unknown>);
    await route.fulfill({
      status: 422,
      contentType: "application/json",
      body: JSON.stringify({ detail: "Браузерная проверка: сервер отказал" }),
    });
  });

  const newThemeSurfaces: string[] = [];
  for (const theme of ["light", "dark"] as const) {
    await page.setViewportSize({ width: 1280, height: 720 });
    await setTheme(page, theme);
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

    await dialog.getByLabel("Дата погрузки").fill("2026-10-20");
    await dialog.getByLabel("Дата выгрузки").fill("2026-10-21");
    await dialog.getByLabel("Перевозчик", { exact: true }).fill("ООО Тестовый перевозчик");
    await dialog.getByRole("button", { name: "Создать", exact: true }).click();
    const alert = dialog.getByRole("alert");
    await expect(alert).toHaveText("Заполните все поля — они обязательны");

    const addCity = async (label: string, city: string) => {
      const input = dialog.getByLabel(label, { exact: true });
      await input.fill(city);
      await input.press("Enter");
    };
    await addCity("Города погрузки", "Москва");
    await addCity("Города погрузки", "Тверь");
    await addCity("Города выгрузки", "Казань");
    await addCity("Города выгрузки", "Пермь");
    await dialog.getByRole("button", { name: "Создать", exact: true }).click();
    await expect(alert).toHaveText("Браузерная проверка: сервер отказал");
    expect(posts.at(-1)).toMatchObject({
      lead_id: LEAD_ID,
      carrier_name: "ООО Тестовый перевозчик",
      carrier_inn: "",
      carrier_contact: "",
      loading_cities: ["Москва", "Тверь"],
      loading_date_from: "2026-10-20",
      unloading_cities: ["Казань", "Пермь"],
      unloading_date_from: "2026-10-21",
    });
    await expect(
      dialog.locator(".crm-token-field--new").nth(0).locator(":scope > span"),
    ).toHaveCount(2);
    await expect(
      dialog.locator(".crm-token-field--new").nth(1).locator(":scope > span"),
    ).toHaveCount(2);

    const accessibleFields = [
      "Города погрузки",
      "Города выгрузки",
      "Дата погрузки",
      "Дата выгрузки",
      "Перевозчик",
      "ИНН перевозчика",
      "Контакт перевозчика",
    ];
    for (const label of accessibleFields) {
      await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
      await expect(dialog.getByLabel(label, { exact: true })).toBeEnabled();
    }
    await expect(alert).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Отмена" })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: "Создать", exact: true })).toBeEnabled();
    const loadingCities = dialog.getByLabel("Города погрузки");
    await loadingCities.focus();
    await expect(loadingCities).toBeFocused();
    await loadingCities.blur();
    await page.mouse.move(0, 0);

    const tokens = await quickDialogThemeTokens(page);
    const cityField = dialog.locator(".crm-token-field--new").first();
    await expect
      .poll(() => cityField.evaluate((element) => getComputedStyle(element).borderTopColor))
      .toBe(tokens.line);
    const themeSurface = await dialog.evaluate((panel) => getComputedStyle(panel).backgroundColor);
    newThemeSurfaces.push(themeSurface);
    const actualStyles = await dialog.evaluate((panel) => {
      const backdrop = panel.parentElement!;
      const input = panel.querySelector<HTMLInputElement>("#quick-ship-carrier-name")!;
      const cityField = panel.querySelector<HTMLElement>(".crm-token-field--new")!;
      const cancel = Array.from(
        panel.querySelectorAll<HTMLButtonElement>('button[type="button"]'),
      ).find((button) => button.textContent?.trim() === "Отмена")!;
      const submit = panel.querySelector<HTMLButtonElement>('button[type="submit"]')!;
      const alert = panel.querySelector<HTMLElement>('[role="alert"]')!;
      const panelStyle = getComputedStyle(panel);
      const backdropStyle = getComputedStyle(backdrop);
      const inputStyle = getComputedStyle(input);
      const cityStyle = getComputedStyle(cityField);
      const cancelStyle = getComputedStyle(cancel);
      const submitStyle = getComputedStyle(submit);
      return {
        panel: {
          background: panelStyle.backgroundColor,
          border: panelStyle.borderTopColor,
          borderWidth: panelStyle.borderTopWidth,
          radius: panelStyle.borderTopLeftRadius,
          shadow: panelStyle.boxShadow,
        },
        backdrop: {
          padding: backdropStyle.padding,
          alignment: backdropStyle.alignItems,
          filter: backdropStyle.backdropFilter,
          background: backdropStyle.backgroundColor,
        },
        input: {
          background: inputStyle.backgroundColor,
          border: inputStyle.borderTopColor,
          radius: inputStyle.borderTopLeftRadius,
          color: inputStyle.color,
        },
        cityField: {
          background: cityStyle.backgroundColor,
          border: cityStyle.borderTopColor,
          radius: cityStyle.borderTopLeftRadius,
        },
        cancel: {
          background: cancelStyle.backgroundColor,
          border: cancelStyle.borderTopColor,
          radius: cancelStyle.borderTopLeftRadius,
          color: cancelStyle.color,
        },
        submit: {
          gradient: submitStyle.backgroundImage,
          radius: submitStyle.borderTopLeftRadius,
          shadow: submitStyle.boxShadow,
        },
        alertColor: getComputedStyle(alert).color,
      };
    });
    expect(actualStyles).toMatchObject({
      panel: {
        background: tokens.surface,
        border: tokens.line,
        borderWidth: "1px",
        radius: tokens.radius3,
        shadow: tokens.shadow,
      },
      backdrop: {
        padding: "24px",
        alignment: "center",
        filter: "blur(4px)",
        background: tokens.overlay,
      },
      input: {
        background: tokens.surface2,
        border: tokens.line,
        radius: "9px",
        color: tokens.ink,
      },
      cityField: {
        background: tokens.surface2,
        border: tokens.line,
        radius: "9px",
      },
      cancel: {
        background: tokens.surface2,
        border: tokens.line,
        radius: "8px",
        color: tokens.ink2,
      },
      submit: {
        gradient: tokens.gradient,
        radius: "8px",
        shadow: tokens.accentShadow,
      },
      alertColor: tokens.danger,
    });

    for (const width of REFERENCE_WIDTHS) {
      for (const height of REFERENCE_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await expect(dialog).toBeVisible();
        await expectResponsivePageWidth(page, width);
        const geometry = await expectDialogContentFits(dialog, width, height);
        expect(geometry.backdrop).toMatchObject({
          padding: width <= 680 ? "10px" : "24px",
          alignment: width <= 680 ? "flex-end" : "center",
          filter: "blur(4px)",
        });
        if (width <= 680) {
          expect(geometry.panel.borderRadius.bottomLeft).toBe("0px");
          expect(geometry.panel.borderRadius.bottomRight).toBe("0px");
        } else {
          expect(geometry.panel.borderRadius.bottomLeft).toBe(tokens.radius3);
          expect(geometry.panel.borderRadius.bottomRight).toBe(tokens.radius3);
        }
        for (const label of accessibleFields)
          await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
        await expect(alert).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Отмена" })).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Создать", exact: true })).toBeVisible();
      }
    }

    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(newThemeSurfaces[0]).not.toBe(newThemeSurfaces[1]);
  expect(posts).toHaveLength(2);

  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const profileMenu = page.getByRole("menu");
  const viewSwitch = profileMenu.getByRole("switch", { name: "Новый вид" });
  await expect(viewSwitch).toHaveAttribute("aria-checked", "true");
  await viewSwitch.click();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  if (await profileMenu.isVisible()) await profileButton.click();

  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await page.getByRole("button", { name: "Создать заявку" }).click();
    const dialog = page.getByRole("dialog", { name: "Новая заявка" });
    await expect(dialog).toBeVisible();
    await expect(dialog).not.toHaveClass(/nv-modal-panel--crm-new|crm-quick-shipment-modal/);
    await expect(dialog.locator("xpath=..")).not.toHaveClass(/nv-modal-backdrop--crm-new/);
    await expect(dialog.locator(".crm-quick-shipment--new")).toHaveCount(0);
    await expect(dialog.locator(".crm-token-field--new")).toHaveCount(0);

    const accessibleFields = [
      "Города погрузки",
      "Города выгрузки",
      "Дата погрузки",
      "Дата выгрузки",
      "Перевозчик",
      "ИНН перевозчика",
      "Контакт перевозчика",
    ];
    for (const label of accessibleFields) {
      await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
      await expect(dialog.getByLabel(label, { exact: true })).toBeEnabled();
    }
    await expect(dialog.getByRole("button", { name: "Отмена" })).toBeEnabled();
    await expect(dialog.getByRole("button", { name: "Создать", exact: true })).toBeEnabled();

    for (const width of REFERENCE_WIDTHS) {
      for (const height of REFERENCE_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await expect(dialog).toBeVisible();
        await expectResponsivePageWidth(page, width);
        const geometry = await expectDialogContentFits(dialog, width, height);
        expect(geometry.backdrop).toMatchObject({ padding: "16px", alignment: "center" });
        expect(geometry.panel.borderRadius).toEqual({
          topLeft: "6px",
          topRight: "6px",
          bottomLeft: "6px",
          bottomRight: "6px",
        });
        for (const label of accessibleFields)
          await expect(dialog.getByLabel(label, { exact: true })).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Отмена" })).toBeVisible();
        await expect(dialog.getByRole("button", { name: "Создать", exact: true })).toBeVisible();
      }
    }
    await dialog.getByRole("button", { name: "Отмена" }).click();
    await expect(dialog).toHaveCount(0);
  }
  expect(posts).toHaveLength(2);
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
