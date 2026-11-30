import { expect, test, type Page } from "@playwright/test";

const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const THEME_STORAGE_KEY = "crm-theme";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;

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
