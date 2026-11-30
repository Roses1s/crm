import { expect, test, type Locator, type Page } from "@playwright/test";

const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const THEME_STORAGE_KEY = "crm-theme";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;
const REFERENCE_HEIGHTS = [720, 680] as const;

type Theme = "light" | "dark";

async function selectAppearance(page: Page, view: "old" | "new", theme: Theme) {
  await page.goto("/login");
  await page.evaluate(
    ({ viewKey, themeKey, viewValue, themeValue }) => {
      window.localStorage.setItem(viewKey, viewValue);
      window.localStorage.setItem(themeKey, themeValue);
    },
    {
      viewKey: UI_VIEW_STORAGE_KEY,
      themeKey: THEME_STORAGE_KEY,
      viewValue: view,
      themeValue: theme,
    },
  );
}

async function signIn(page: Page, view: "old" | "new") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await expect
    .poll(() => page.evaluate((key) => window.localStorage.getItem(key), UI_VIEW_STORAGE_KEY))
    .toBe(view);
}

async function expectNoPageOverflow(page: Page, width: number) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.viewport).toBe(width);
  expect(dimensions.document, `document width at viewport ${width}`).toBeLessThanOrEqual(width);
  expect(dimensions.body, `body width at viewport ${width}`).toBeLessThanOrEqual(width);
}

async function expectResponsivePageWidth(page: Page, width: number) {
  const dimensions = await page.evaluate(() => ({
    viewport: window.innerWidth,
    document: document.documentElement.scrollWidth,
    body: document.body.scrollWidth,
  }));
  expect(dimensions.viewport).toBe(width);
  expect(dimensions.document, `document width at viewport ${width}`).toBeLessThanOrEqual(width + 1);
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

/** Дожидаемся завершения CSS transitions, не заменяя точные цветовые проверки паузой. */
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

async function newViewTokens(page: Page) {
  return page.evaluate(() => {
    const probe = document.createElement("div");
    probe.style.position = "fixed";
    probe.style.visibility = "hidden";
    document.body.append(probe);

    probe.style.border = "1px solid var(--nv-line)";
    const line = getComputedStyle(probe).borderTopColor;
    probe.style.backgroundColor = "var(--nv-bg)";
    const page = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--nv-surface)";
    const surface = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--nv-surface-2)";
    const surface2 = getComputedStyle(probe).backgroundColor;
    probe.style.backgroundColor = "var(--nv-ink)";
    const ink = getComputedStyle(probe).backgroundColor;
    probe.style.color = "var(--nv-accent-ink)";
    const accentInk = getComputedStyle(probe).color;
    probe.style.color = "var(--nv-danger)";
    const danger = getComputedStyle(probe).color;
    probe.style.borderRadius = "var(--nv-r-2)";
    const radius2 = getComputedStyle(probe).borderTopLeftRadius;
    probe.style.borderRadius = "var(--nv-r-3)";
    const radius3 = getComputedStyle(probe).borderTopLeftRadius;
    probe.style.boxShadow = "var(--nv-shadow-xs)";
    const shadowXs = getComputedStyle(probe).boxShadow;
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
      page,
      surface,
      surface2,
      ink,
      accentInk,
      danger,
      radius2,
      radius3,
      shadowXs,
      shadow,
      overlay,
      gradient,
      accentShadow,
    };
  });
}

async function expectCrmDialogWithinViewport(
  page: Page,
  dialog: Locator,
  width: number,
  height: number,
) {
  const geometry = await dialog.evaluate((panel) => {
    const rect = panel.getBoundingClientRect();
    const backdrop = panel.parentElement!;
    const backdropStyle = getComputedStyle(backdrop);
    const panelStyle = getComputedStyle(panel);
    const contents = Array.from(
      panel.querySelectorAll<HTMLElement>("button, input, [role='alert']"),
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
      contents,
    };
  });

  expect(geometry.panel.left).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.panel.top).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.panel.right).toBeLessThanOrEqual(width + 0.5);
  expect(geometry.panel.bottom).toBeLessThanOrEqual(height + 0.5);
  expect(geometry.panel.width).toBeGreaterThan(0);
  expect(geometry.panel.height).toBeGreaterThan(0);
  for (const content of geometry.contents) {
    expect(content.width).toBeGreaterThan(0);
    expect(content.height).toBeGreaterThan(0);
    expect(content.left).toBeGreaterThanOrEqual(geometry.panel.left - 1);
    expect(content.top).toBeGreaterThanOrEqual(geometry.panel.top - 1);
    expect(content.right).toBeLessThanOrEqual(geometry.panel.right + 1);
    expect(content.bottom).toBeLessThanOrEqual(geometry.panel.bottom + 1);
  }

  const tokens = await newViewTokens(page);
  expect(geometry.panel).toMatchObject({
    background: tokens.surface,
    borderColor: tokens.line,
    borderWidth: "1px",
    shadow: tokens.shadow,
    borderRadius: {
      topLeft: tokens.radius3,
      topRight: tokens.radius3,
    },
  });
  expect(geometry.backdrop).toMatchObject({
    background: tokens.overlay,
    filter: "blur(4px)",
    alignment: width <= 680 ? "flex-end" : "center",
    padding: width <= 680 ? "10px" : "24px",
  });
  if (width <= 680) {
    expect(geometry.panel.borderRadius.bottomLeft).toBe("0px");
    expect(geometry.panel.borderRadius.bottomRight).toBe("0px");
  } else {
    expect(geometry.panel.borderRadius.bottomLeft).toBe(tokens.radius3);
    expect(geometry.panel.borderRadius.bottomRight).toBe(tokens.radius3);
  }
}

test("список заявок: геометрия, цвета, прокрутка и доступность в обеих темах и контрольных viewport", async ({
  page,
}) => {
  await selectAppearance(page, "new", "light");
  await signIn(page, "new");
  await page.goto("/shipments");
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.getByRole("link", { name: "PW-161" })).toBeVisible();
  await expect(page.getByRole("link", { name: "PW-160" })).toBeVisible();

  for (const theme of ["light", "dark"] as const) {
    if (theme === "dark") {
      await page.getByRole("button", { name: "Меню профиля" }).click();
      const themeSwitch = page.getByRole("switch", { name: "Тёмный режим" });
      await expect(themeSwitch).toHaveAttribute("aria-checked", "false");
      await themeSwitch.click();
      await expect(themeSwitch).toHaveAttribute("aria-checked", "true");
      await expect(page.locator("html")).toHaveClass(/dark/);
      await page.getByRole("button", { name: "Меню профиля" }).click();
    } else {
      await expect(page.locator("html")).not.toHaveClass(/dark/);
    }

    for (const width of REFERENCE_WIDTHS) {
      await page.setViewportSize({ width, height: 900 });
      await expect(page.locator("html")).toHaveAttribute("data-ui", "new");

      const table = page.locator(".crm-shipments-table--new");
      const tableWrap = page.locator(".crm-shipments-table-wrap");
      await expect(table).toBeVisible();
      await tableWrap.evaluate((element) => {
        element.scrollLeft = 0;
      });
      await expect(table.locator("thead th")).toHaveCount(8);
      await expect(page.getByRole("group", { name: "Фильтр по статусу" })).toBeVisible();

      const allStatuses = page
        .getByRole("group", { name: "Фильтр по статусу" })
        .getByRole("button", { name: "Все", exact: true });
      const loadMore = page.getByRole("button", { name: "Показать ещё 80 из 161" });
      await expect(allStatuses).toHaveAttribute("aria-pressed", "true");
      await expect(allStatuses).toBeEnabled();
      await expect(loadMore).toBeEnabled();
      await allStatuses.focus();
      await expect(allStatuses).toBeFocused();
      await loadMore.focus();
      await expect(loadMore).toBeFocused();

      const negativeRow = table
        .locator("tbody tr.crm-shipments-table__row")
        .filter({ has: page.getByRole("link", { name: "PW-161" }) });
      const positiveRow = table
        .locator("tbody tr.crm-shipments-table__row")
        .filter({ has: page.getByRole("link", { name: "PW-160" }) });
      const nullRow = table
        .locator("tbody tr.crm-shipments-table__row")
        .filter({ has: page.getByRole("link", { name: "PW-159" }) });
      await expect(negativeRow).toBeVisible();
      await expect(positiveRow).toBeVisible();
      await expect(nullRow.locator("td").nth(6)).toHaveText("—");
      await expect(nullRow.locator("td").nth(7)).toHaveText("—");

      const dateCell = negativeRow.locator("td").nth(1);
      const carrierCell = negativeRow.locator("td").nth(4);
      const negativeMargin = negativeRow.locator("td").nth(6);
      const positiveMargin = positiveRow.locator("td").nth(6);
      await expect(negativeMargin).toHaveText("-61,48");
      await expect(positiveMargin).toHaveText("184,43");
      await expect(negativeMargin).toHaveClass(/crm-shipments-table__money--minus/);
      await expect(positiveMargin).toHaveClass(/crm-shipments-table__money--plus/);

      const expectedColors = await page.evaluate(() => {
        function resolveColor(variable: string): string {
          const probe = document.createElement("span");
          probe.style.color = `var(${variable})`;
          document.body.append(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        }

        return {
          money: resolveColor("--nv-money"),
          danger: resolveColor("--nv-danger"),
          ink2: resolveColor("--nv-ink-2"),
        };
      });
      expect(await dateCell.evaluate((cell) => getComputedStyle(cell).color)).toBe(
        expectedColors.ink2,
      );
      expect(await carrierCell.evaluate((cell) => getComputedStyle(cell).color)).toBe(
        expectedColors.ink2,
      );
      expect(await positiveMargin.evaluate((cell) => getComputedStyle(cell).color)).toBe(
        expectedColors.money,
      );
      expect(await negativeMargin.evaluate((cell) => getComputedStyle(cell).color)).toBe(
        expectedColors.danger,
      );
      expect(await positiveMargin.evaluate((cell) => getComputedStyle(cell).textAlign)).toBe(
        "right",
      );

      const headerGeometry = await table.locator("thead th").evaluateAll((headers) => {
        const moneyHeaders = headers.slice(6);
        return {
          count: headers.length,
          height: headers[0]?.getBoundingClientRect().height ?? 0,
          alignments: moneyHeaders.map((header) => getComputedStyle(header).textAlign),
        };
      });
      expect(headerGeometry.count).toBe(8);
      expect(headerGeometry.height).toBeGreaterThanOrEqual(37);
      expect(headerGeometry.height).toBeLessThanOrEqual(39);
      expect(headerGeometry.alignments).toEqual(["right", "right"]);

      const rowGeometry = await negativeRow.evaluate((row) => {
        const rect = row.getBoundingClientRect();
        const client = row.querySelector<HTMLElement>(".crm-shipments-table__client")!;
        const route = row.querySelector<HTMLElement>(".crm-shipments-table__route")!;
        const avatar = row.querySelector<HTMLElement>(".crm-shipments-table__seller .nv-avatar")!;
        const clientRect = client.getBoundingClientRect();
        const routeRect = route.getBoundingClientRect();
        const avatarRect = avatar.getBoundingClientRect();
        return {
          height: rect.height,
          clientText: client.textContent?.trim(),
          routeText: route.textContent?.trim(),
          clientTop: clientRect.top,
          routeTop: routeRect.top,
          avatarText: avatar.textContent?.trim(),
          avatarWidth: avatarRect.width,
          avatarHeight: avatarRect.height,
        };
      });
      expect(rowGeometry.height).toBeGreaterThanOrEqual(53);
      expect(rowGeometry.height).toBeLessThanOrEqual(56);
      expect(rowGeometry.clientText).toBe("Тестовый клиент 161");
      expect(rowGeometry.routeText).toBe("Москва → Санкт-Петербург");
      expect(rowGeometry.routeTop).toBeGreaterThan(rowGeometry.clientTop);
      expect(rowGeometry.avatarText).toBe("БТ");
      expect(rowGeometry.avatarWidth).toBe(24);
      expect(rowGeometry.avatarHeight).toBe(24);

      const overflow = await tableWrap.evaluate((element) => ({
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: getComputedStyle(element).overflowX,
      }));
      expect(overflow.overflowX).toBe("auto");
      expect(overflow.scrollWidth).toBeGreaterThanOrEqual(1160);
      if (width <= 1280) {
        expect(overflow.scrollWidth).toBeGreaterThan(overflow.clientWidth);
        await tableWrap.evaluate((element) => {
          element.scrollLeft = element.scrollWidth;
        });
        expect(await tableWrap.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
      }
      await expectNoPageOverflow(page, width);
      expect(await page.evaluate(() => window.scrollX)).toBe(0);
    }
  }

  // Legacy — контроль области действия: те же восемь колонок и обычные
  // utility-классы, без таблицы/контейнера новых стилей и без CSS-протечек.
  await page.setViewportSize({ width: 1568, height: 900 });
  await page.getByRole("button", { name: "Меню профиля" }).click();
  const viewSwitch = page.getByRole("switch", { name: "Новый вид" });
  await expect(viewSwitch).toHaveAttribute("aria-checked", "true");
  await viewSwitch.click();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");

  for (const width of REFERENCE_WIDTHS) {
    await page.setViewportSize({ width, height: 900 });
    const legacyTable = page.locator("table");
    await expect(legacyTable.locator("thead th")).toHaveCount(8);
    await expect(page.locator(".crm-shipments-page--new")).toHaveCount(0);
    await expect(page.locator(".crm-shipments-table-wrap")).toHaveCount(0);
    await expect(legacyTable).not.toHaveClass(/nv-table|crm-shipments-table--new/);
    await expect(legacyTable.locator("thead th").nth(6)).toHaveCSS("text-align", "right");
    await expectNoPageOverflow(page, width);
  }
});

test("карточка заявки: лента, прокрутка, диалог и стили на всех контрольных размерах", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.setViewportSize({ width: 1568, height: 720 });
  await selectAppearance(page, "new", "light");
  await signIn(page, "new");
  await page.goto("/shipments");
  await page.getByRole("link", { name: "PW-161" }).click();
  await expect(page).toHaveURL(/\/shipments\/\d+$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");

  const workspace = page.locator(".crm-lead-workspace--new");
  const main = workspace.locator(":scope > main");
  const aside = workspace.locator(":scope > aside.crm-lead-chatter-column--new");
  const editor = page.getByRole("textbox", { name: "Текст внутреннего примечания" });
  const timeline = page.locator(".crm-lead-chatter--new > div:last-child");
  await expect(workspace).toBeVisible();
  await expect(aside).toBeVisible();
  await expect(editor).toBeVisible();
  await expect(timeline).toBeVisible();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/shipments") && request.method() !== "GET") {
      writes.push(`${request.method()} ${request.url()}`);
    }
  });

  await page.evaluate(() => {
    const timeline = document.querySelector<HTMLElement>(".crm-lead-chatter--new > div:last-child");
    if (!timeline) throw new Error("Не найдена лента заявки");
    for (let index = 0; index < 32; index += 1) {
      const entry = document.createElement("div");
      entry.dataset.layoutFixture = "shipment-timeline-scroll";
      entry.setAttribute("aria-hidden", "true");
      entry.style.height = "44px";
      entry.textContent = `Тестовая запись заявки ${index + 1}`;
      timeline.append(entry);
    }
  });

  const detailsToggle = page.getByRole("button", { name: "Водитель и подписант" });
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
  await expect(page.getByLabel("ФИО водителя")).not.toBeVisible();
  await detailsToggle.focus();
  await expect(detailsToggle).toBeFocused();
  await detailsToggle.click();
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
  await expect(page.getByLabel("ФИО водителя")).toBeVisible();
  await detailsToggle.click();
  await expect(detailsToggle).toHaveAttribute("aria-expanded", "false");

  const themeSurfaces: Record<Theme, string> = { light: "", dark: "" };
  for (const theme of ["light", "dark"] as const) {
    await setTheme(page, theme);
    await waitForCssTransitions(page);
    const tokens = await newViewTokens(page);

    for (const width of REFERENCE_WIDTHS) {
      for (const height of REFERENCE_HEIGHTS) {
        await page.setViewportSize({ width, height });
        await page.evaluate(() => {
          window.scrollTo(0, 0);
          const form = document.querySelector<HTMLElement>(".crm-shipment-form-main--new");
          const timeline = document.querySelector<HTMLElement>(
            ".crm-lead-chatter--new > div:last-child",
          );
          if (form) form.scrollTop = 0;
          if (timeline) timeline.scrollTop = 0;
        });
        await expect(workspace).toBeVisible();
        await expect(main).toBeVisible();
        await expect(aside).toBeVisible();
        await expectResponsivePageWidth(page, width);

        const geometry = await page.evaluate(() => {
          const root = document.querySelector<HTMLElement>(".crm-lead-workspace--new")!;
          const form = root.querySelector<HTMLElement>(":scope > main")!;
          const feed = root.querySelector<HTMLElement>(
            ":scope > aside.crm-lead-chatter-column--new",
          )!;
          const timeline = feed.querySelector<HTMLElement>(
            ".crm-lead-chatter--new > div:last-child",
          )!;
          const stagebar = root.querySelector<HTMLElement>(".crm-lead-stagebar")!;
          const rootRect = root.getBoundingClientRect();
          const formRect = form.getBoundingClientRect();
          const feedRect = feed.getBoundingClientRect();
          return {
            root: {
              width: rootRect.width,
              height: rootRect.height,
              flexDirection: getComputedStyle(root).flexDirection,
              overflow: getComputedStyle(root).overflow,
            },
            form: {
              left: formRect.left,
              right: formRect.right,
              top: formRect.top,
              bottom: formRect.bottom,
              height: formRect.height,
              overflowY: getComputedStyle(form).overflowY,
              scrollHeight: form.scrollHeight,
              clientHeight: form.clientHeight,
            },
            feed: {
              left: feedRect.left,
              top: feedRect.top,
              right: feedRect.right,
              bottom: feedRect.bottom,
              width: feedRect.width,
              height: feedRect.height,
              overflow: getComputedStyle(feed).overflow,
            },
            timeline: {
              overflowY: getComputedStyle(timeline).overflowY,
              scrollHeight: timeline.scrollHeight,
              clientHeight: timeline.clientHeight,
            },
            stagePosition: getComputedStyle(stagebar).position,
            documentHeight: document.documentElement.scrollHeight,
            viewportHeight: window.innerHeight,
          };
        });

        if (width > 1240) {
          expect(geometry.root.flexDirection).toBe("row");
          expect(Math.abs(geometry.feed.width / geometry.root.width - 0.375)).toBeLessThan(0.005);
          expect(Math.abs(geometry.form.right - geometry.feed.left)).toBeLessThanOrEqual(1);
          expect(geometry.feed.top).toBeLessThanOrEqual(geometry.form.top + 1);

          if (height >= 700) {
            expect(geometry.root.height).toBeCloseTo(height - 64 - 84, 0);
            expect(geometry.root.overflow).toBe("hidden");
            expect(geometry.form.overflowY).toBe("auto");
            expect(geometry.feed.height).toBeCloseTo(geometry.root.height, 0);
            expect(geometry.timeline.overflowY).toBe("auto");
            expect(geometry.form.scrollHeight).toBeGreaterThan(geometry.form.clientHeight);
            expect(geometry.timeline.scrollHeight).toBeGreaterThan(geometry.timeline.clientHeight);
            expect(geometry.stagePosition).toBe("sticky");
          } else {
            expect(geometry.form.overflowY).toBe("visible");
            expect(geometry.timeline.overflowY).toBe("visible");
            expect(geometry.documentHeight).toBeGreaterThan(geometry.viewportHeight);
            expect(geometry.stagePosition).toBe("static");
          }
        } else {
          expect(geometry.root.flexDirection).toBe("column");
          expect(geometry.feed.top).toBeGreaterThanOrEqual(geometry.form.bottom - 1);
          expect(geometry.feed.width).toBeCloseTo(geometry.root.width, 0);
          expect(geometry.form.overflowY).toBe("visible");
          expect(geometry.documentHeight).toBeGreaterThan(geometry.viewportHeight);
          expect(geometry.timeline.overflowY).toBe("auto");
          expect(geometry.stagePosition).toBe("static");
          const expectedFeedHeight = width <= 680 ? height * 0.72 : 560;
          expect(geometry.feed.height).toBeCloseTo(expectedFeedHeight, 0);
        }

        // The theme token can still be interpolating after the switch; wait for the browser's
        // CSS transitions and then require the exact token, without a color tolerance.
        await waitForCssTransitions(page);
        const carrierCard = page.locator(".crm-shipment-group--carrier");
        await expect
          .poll(() => carrierCard.evaluate((element) => getComputedStyle(element).borderTopColor))
          .toBe(tokens.line);

        const actualStyles = await page.evaluate(() => {
          const main = document.querySelector<HTMLElement>(".crm-shipment-form-main--new")!;
          const card = document.querySelector<HTMLElement>(".crm-shipment-group--carrier")!;
          const input = document.querySelector<HTMLInputElement>("#ship-carrier-name")!;
          const toggle = document.querySelector<HTMLButtonElement>(
            ".crm-shipment-carrier-details-toggle",
          )!;
          const chatter = document.querySelector<HTMLElement>(".crm-lead-chatter--new")!;
          const cardStyle = getComputedStyle(card);
          const inputStyle = getComputedStyle(input);
          const toggleStyle = getComputedStyle(toggle);
          return {
            pageBackground: getComputedStyle(main).backgroundColor,
            card: {
              background: cardStyle.backgroundColor,
              border: cardStyle.borderTopColor,
              borderWidth: cardStyle.borderTopWidth,
              borderStyle: cardStyle.borderTopStyle,
              radius: cardStyle.borderTopLeftRadius,
              shadow: cardStyle.boxShadow,
            },
            input: {
              background: inputStyle.backgroundColor,
              border: inputStyle.borderTopColor,
              radius: inputStyle.borderTopLeftRadius,
            },
            toggle: {
              background: toggleStyle.backgroundColor,
              border: toggleStyle.borderTopColor,
              color: toggleStyle.color,
              radius: toggleStyle.borderTopLeftRadius,
            },
            chatterBackground: getComputedStyle(chatter).backgroundColor,
          };
        });
        themeSurfaces[theme] = actualStyles.card.background;
        expect(actualStyles).toMatchObject({
          pageBackground: tokens.page,
          card: {
            background: tokens.surface,
            border: tokens.line,
            borderWidth: "1px",
            borderStyle: "solid",
            radius: width <= 680 ? "11px" : tokens.radius2,
            shadow: tokens.shadowXs,
          },
          input: {
            background: tokens.surface2,
            border: tokens.line,
            radius: "8px",
          },
          toggle: {
            background: tokens.surface2,
            border: tokens.line,
            color: tokens.accentInk,
            radius: "8px",
          },
          chatterBackground: tokens.surface2,
        });
        await expect(detailsToggle).toHaveAttribute("aria-expanded", "false");

        const copyAction = page.getByRole("button", { name: "Копировать заявку" });
        const deleteAction = page.getByRole("button", { name: "Удалить заявку" });
        const openLead = page.getByRole("link", { name: "Открыть лид" });
        await expect(copyAction).toBeVisible();
        await expect(copyAction).toBeEnabled();
        await copyAction.focus();
        await expect(copyAction).toBeFocused();
        await expect(openLead).toBeVisible();
        await openLead.focus();
        await expect(openLead).toBeFocused();
        await expect(deleteAction).toBeVisible();
        await expect(deleteAction).toBeEnabled();

        await editor.scrollIntoViewIfNeeded();
        await expect(editor).toBeVisible();
        await expect(editor).toBeEnabled();
        await editor.fill("Проверка доступности редактора ленты");
        const logAction = page.getByRole("button", { name: "Лог", exact: true });
        await expect(logAction).toBeVisible();
        await expect(logAction).toBeEnabled();
        await logAction.focus();
        await expect(logAction).toBeFocused();
        await editor.fill("");
        const searchAction = page.getByRole("button", { name: "Поиск по ленте" });
        const attachmentsAction = page.getByRole("button", { name: "Вложения: 0" });
        await searchAction.focus();
        await expect(searchAction).toBeFocused();
        await attachmentsAction.focus();
        await expect(attachmentsAction).toBeFocused();

        await deleteAction.click();
        const dialog = page.getByRole("dialog", { name: "Удаление заявки" });
        await expect(dialog).toBeVisible();
        await expect(
          dialog.getByRole("heading", { name: "Удалить заявку безвозвратно?" }),
        ).toBeVisible();
        await expectCrmDialogWithinViewport(page, dialog, width, height);
        const deleteModalStyles = await page.evaluate(() => {
          const panel = document.querySelector<HTMLElement>(
            '[role="dialog"][aria-label="Удаление заявки"]',
          )!;
          const cancel = panel.querySelector<HTMLButtonElement>('button[type="button"]')!;
          const confirm = Array.from(panel.querySelectorAll<HTMLButtonElement>("button")).find(
            (button) => button.textContent?.includes("Удалить навсегда"),
          )!;
          const cancelStyle = getComputedStyle(cancel);
          const confirmStyle = getComputedStyle(confirm);
          return {
            cancel: {
              background: cancelStyle.backgroundColor,
              border: cancelStyle.borderTopColor,
              radius: cancelStyle.borderTopLeftRadius,
            },
            confirm: {
              background: confirmStyle.backgroundColor,
              radius: confirmStyle.borderTopLeftRadius,
            },
          };
        });
        expect(deleteModalStyles.cancel).toMatchObject({
          background: tokens.surface2,
          border: tokens.line,
          radius: "8px",
        });
        expect(deleteModalStyles.confirm).toMatchObject({
          background: tokens.danger,
          radius: "8px",
        });
        const cancel = dialog.getByRole("button", { name: "Отмена" });
        const confirm = dialog.getByRole("button", { name: "Удалить навсегда" });
        await expect(cancel).toBeVisible();
        await expect(cancel).toBeEnabled();
        await expect(confirm).toBeVisible();
        await expect(confirm).toBeEnabled();
        await confirm.focus();
        await expect(confirm).toBeFocused();
        await cancel.click();
        await expect(dialog).toHaveCount(0);

        if (width === 1568 && height === 720) {
          const scrollState = await page.evaluate(() => {
            const form = document.querySelector<HTMLElement>(".crm-shipment-form-main--new")!;
            const timeline = document.querySelector<HTMLElement>(
              ".crm-lead-chatter--new > div:last-child",
            )!;
            const initialTimeline = timeline.scrollTop;
            form.scrollTop = 180;
            const formAfterScroll = form.scrollTop;
            const timelineAfterForm = timeline.scrollTop;
            timeline.scrollTop = 120;
            return {
              formScroll: formAfterScroll,
              timelineInitial: initialTimeline,
              timelineAfterForm,
              timelineScroll: timeline.scrollTop,
              formAfterTimeline: form.scrollTop,
            };
          });
          expect(scrollState.formScroll).toBeGreaterThan(0);
          expect(scrollState.timelineAfterForm).toBe(scrollState.timelineInitial);
          expect(scrollState.timelineScroll).toBeGreaterThan(0);
          expect(scrollState.formAfterTimeline).toBe(scrollState.formScroll);
        }
      }
    }
  }
  expect(themeSurfaces.light).not.toBe(themeSurfaces.dark);

  await page.getByRole("button", { name: "Меню профиля" }).click();
  const viewSwitch = page.getByRole("switch", { name: "Новый вид" });
  await expect(viewSwitch).toHaveAttribute("aria-checked", "true");
  await viewSwitch.click();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  const profileMenu = page.getByRole("menu");
  if (await profileMenu.isVisible())
    await page.getByRole("button", { name: "Меню профиля" }).click();

  for (const width of REFERENCE_WIDTHS) {
    for (const height of REFERENCE_HEIGHTS) {
      await page.setViewportSize({ width, height });
      await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
      await expectResponsivePageWidth(page, width);
      await expect(page.locator(".crm-lead-workspace--new")).toHaveCount(0);
      await expect(page.locator(".crm-shipment-group")).toHaveCount(0);
      await expect(page.locator(".crm-lead-chatter--new")).toHaveCount(0);
      await expect(page.getByRole("button", { name: "Водитель и подписант" })).toHaveCount(0);
      await expect(page.getByLabel("ФИО водителя")).toBeVisible();
      await expect(page.getByRole("button", { name: "Копировать заявку" })).toBeVisible();
      await expect(page.getByRole("button", { name: "Удалить заявку" })).toBeVisible();
      const legacyRadius = await page
        .getByLabel("Перевозчик", { exact: true })
        .evaluate((element) => getComputedStyle(element).borderTopLeftRadius);
      expect(legacyRadius).toBe("3px");
    }
  }
  expect(writes).toEqual([]);
});

test("карточка заявки и копия сохраняют черновик при переключении вида", async ({ page }) => {
  await selectAppearance(page, "new", "light");
  await signIn(page, "new");
  await page.goto("/shipments");

  const sourceLink = page.getByRole("link", { name: "PW-161" });
  await expect(sourceLink).toBeVisible();
  await sourceLink.click();
  await expect(page).toHaveURL(/\/shipments\/\d+$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator(".crm-shipment-record-header--new")).toBeVisible();
  await expect(page.locator(".crm-shipment-group")).toHaveCount(5);
  await expect(page.locator(".crm-token-field--new")).toHaveCount(4);
  await expect(page.locator(".crm-lead-chatter--new")).toBeVisible();

  for (const width of [1568, 900, 680, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await expect(page.locator(".crm-shipment-record-header--new")).toBeVisible();
    await expectNoPageOverflow(page, width);
  }

  await page.setViewportSize({ width: 1568, height: 900 });
  const sourceUrl = page.url();
  const writes: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/v1/shipments") && request.method() !== "GET") {
      writes.push(`${request.method()} ${request.url()}`);
    }
  });
  await page.getByRole("button", { name: "Копировать заявку" }).click();
  await expect(page).toHaveURL(/\/shipments\/new\?copy=\d+$/);

  const number = page.getByRole("textbox", { name: "Номер заявки" });
  await expect(number).toHaveValue("");
  const address = page.getByLabel("Адрес погрузки");
  await address.fill("Черновой адрес из браузерного теста");
  await expect(address).toHaveValue("Черновой адрес из браузерного теста");
  expect(page.url()).not.toBe(sourceUrl);
  expect(writes).toEqual([]);

  await page.getByRole("button", { name: "Меню профиля" }).click();
  const viewSwitch = page.getByRole("switch", { name: "Новый вид" });
  await expect(viewSwitch).toHaveAttribute("aria-checked", "true");
  await viewSwitch.click();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect(page.locator(".crm-shipment-group")).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Номер заявки" })).toHaveValue("");
  await expect(page.getByLabel("Адрес погрузки")).toHaveValue(
    "Черновой адрес из браузерного теста",
  );
  expect(writes).toEqual([]);

  // Переключение вида может оставить меню открытым: не закрываем его повторным кликом.
  const profileMenu = page.getByRole("menu");
  if (!(await profileMenu.isVisible())) {
    await page.getByRole("button", { name: "Меню профиля" }).click();
  }
  await expect(profileMenu).toBeVisible();
  const newViewSwitch = profileMenu.getByRole("switch", { name: "Новый вид" });
  await expect(newViewSwitch).toHaveAttribute("aria-checked", "false");
  await newViewSwitch.click();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator(".crm-shipment-group")).toHaveCount(5);
  await expect(page.getByRole("textbox", { name: "Номер заявки" })).toHaveValue("");
  await expect(page.getByLabel("Адрес погрузки")).toHaveValue(
    "Черновой адрес из браузерного теста",
  );
  expect(writes).toEqual([]);
});
