import { expect, test, type Locator, type Page, type Route } from "@playwright/test";

type UiView = "old" | "new";
type Theme = "light" | "dark";
type UserRole = "admin" | "manager";
type ApiCall = { method: string; path: string; body: unknown };

type UserFixture = {
  id: number;
  email: string;
  first_name: string;
  last_name: string;
  role: UserRole;
  is_active: boolean;
};
type AccountantFixture = { id: number; name: string; is_active: boolean };
type BackupFixture = { name: string; size: number };
type BackupsFixture = {
  storage: { files: number; bytes: number; free_bytes: number };
  results: BackupFixture[];
  last_backup_at: string | null;
  age_hours: number | null;
  is_stale: boolean;
};

type ControlledUsersResponse = {
  gate?: Promise<void>;
  status?: number;
  body?: unknown;
};
type MockAdminApiOptions = { usersResponse?: ControlledUsersResponse };
type MockAdminApi = {
  calls: ApiCall[];
  users: () => UserFixture[];
  accountants: () => AccountantFixture[];
  backups: () => BackupsFixture;
};

const UI_VIEW_KEY_PREFIX = "crm.ui.";
const UI_VIEW_KEY_SUFFIX = ".v1";
const THEME_KEY = "crm-theme";
const EMAIL = "admin@example.test";
const PASSWORD = "BrowserTest123!";
const ACCOUNTANT_NAME = "Пухова Елена Витальевна";
const BACKUP_NAME = "crm-2026-10-05_0300-archive-copy-for-browser-test.dump";
const UI_VIEWS: readonly UiView[] = ["old", "new"];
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

// Accepted legacy theme reference from base #c5cd2d1a320b65d5c90afd7cf117c2f8cd4cbc30.
const ACCEPTED_LEGACY_BASE = {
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
} as const;

const ADMIN: UserFixture = {
  id: 1,
  email: EMAIL,
  first_name: "Админ",
  last_name: "Администратор",
  role: "admin",
  is_active: true,
};
const MANAGER: UserFixture = {
  id: 2,
  email: "manager@example.test",
  first_name: "Пётр",
  last_name: "Петров",
  role: "manager",
  is_active: true,
};

function viewStorageKey(userId: number): string {
  return `${UI_VIEW_KEY_PREFIX}${userId}${UI_VIEW_KEY_SUFFIX}`;
}

function createLongFixtureText(seed: string, repeats: number): string {
  return Array.from({ length: repeats }, (_, index) => `${seed}-${index + 1}`).join("-");
}

function createUsers(): UserFixture[] {
  return Array.from({ length: 18 }, (_, index) => {
    if (index === 0) return { ...ADMIN };
    if (index === 1) return { ...MANAGER };
    return {
      id: index + 1,
      email:
        index === 17
          ? `${createLongFixtureText("very.long.address", 5)}@example.test`
          : `employee-${index + 1}@example.test`,
      first_name:
        index === 16 ? createLongFixtureText("ОченьдлинноеИмя", 3) : `Сотрудник${index + 1}`,
      last_name: index === 16 ? createLongFixtureText("ДлиннаяФамилия", 3) : `Фамилия${index + 1}`,
      role: "manager",
      is_active: index !== 14,
    };
  });
}

function createAccountants(): AccountantFixture[] {
  return Array.from({ length: 18 }, (_, index) => ({
    id: index + 1,
    name:
      index === 17
        ? createLongFixtureText("ОченьдлинноеФИОБухгалтера", 8)
        : index === 0
          ? ACCOUNTANT_NAME
          : `Бухгалтер ${index + 1}`,
    is_active: index !== 1,
  }));
}

function createAttempts() {
  return Array.from({ length: 18 }, (_, index) => ({
    id: index + 1,
    username:
      index === 17
        ? `${createLongFixtureText("unknown-user-long-name", 5)}@example.test`
        : `unknown-${index + 1}@example.test`,
    ip_address: `203.0.113.${index + 1}`,
    attempt_time: `2026-10-${String((index % 28) + 1).padStart(2, "0")}T05:00:00+00:00`,
    failures: index + 1,
  }));
}

function cloneBackups(): BackupsFixture {
  return {
    storage: { files: 1284, bytes: 3_865_470_566, free_bytes: 46_170_898_022 },
    results: [
      { name: BACKUP_NAME, size: 186_204_160 },
      { name: "crm-2026-10-04_0300.dump", size: 185_729_024 },
    ],
    last_backup_at: "2026-10-05T03:00:00+00:00",
    age_hours: 4,
    is_stale: false,
  };
}

async function fulfillJson(route: Route, body: unknown, status = 200) {
  await route.fulfill({ status, json: body });
}

async function installMockApi(
  page: Page,
  role: UserRole = "admin",
  options: MockAdminApiOptions = {},
): Promise<MockAdminApi> {
  let users = createUsers();
  let accountants = createAccountants();
  let backups = cloneBackups();
  const attempts = createAttempts();
  const calls: ApiCall[] = [];
  const profile = role === "admin" ? ADMIN : MANAGER;

  await page.route("**/api/v1/auth/login", async (route) => {
    await fulfillJson(route, {
      access_token: "mock-browser-access-token",
      token_type: "bearer",
      expires_in: 3600,
    });
  });
  await page.route("**/api/v1/auth/refresh", async (route) => {
    await fulfillJson(route, {
      access_token: "mock-browser-refreshed-token",
      token_type: "bearer",
      expires_in: 3600,
    });
  });
  await page.route("**/api/v1/auth/me", async (route) => {
    await fulfillJson(route, profile);
  });
  await page.route("**/api/v1/auth/logout", async (route) => {
    await route.fulfill({ status: 204, body: "" });
  });
  await page.route("**/api/v1/launcher/apps", async (route) => {
    await fulfillJson(route, [
      {
        id: 1,
        slug: "crm",
        name: "CRM",
        description: "Воронка продаж",
        icon: "Kanban",
        route: "/crm",
        min_role: "manager",
      },
    ]);
  });

  await page.route("**/api/v1/admin/**", async (route) => {
    const request = route.request();
    const method = request.method().toUpperCase();
    const path = new URL(request.url()).pathname.replace(/^\/api\/v1/, "");
    const body = request.postData() ? request.postDataJSON() : undefined;
    calls.push({ method, path, body });

    if (method === "GET" && path === "/admin/users") {
      if (options.usersResponse?.gate) await options.usersResponse.gate;
      await fulfillJson(
        route,
        options.usersResponse?.body ?? users,
        options.usersResponse?.status ?? 200,
      );
      return;
    }
    if (method === "POST" && path === "/admin/users") {
      const created: UserFixture = {
        id: Math.max(...users.map((user) => user.id)) + 1,
        email: String((body as { email?: unknown } | undefined)?.email ?? ""),
        first_name: String((body as { first_name?: unknown } | undefined)?.first_name ?? ""),
        last_name: String((body as { last_name?: unknown } | undefined)?.last_name ?? ""),
        role: (body as { role?: UserRole } | undefined)?.role ?? "manager",
        is_active: true,
      };
      users = [...users, created];
      await fulfillJson(route, created, 201);
      return;
    }
    const userMatch = path.match(/^\/admin\/users\/(\d+)$/);
    if (userMatch && method === "PATCH") {
      const id = Number(userMatch[1]);
      const update = (body ?? {}) as Partial<UserFixture>;
      users = users.map((user) => (user.id === id ? { ...user, ...update } : user));
      await fulfillJson(
        route,
        users.find((user) => user.id === id),
      );
      return;
    }
    if (userMatch && method === "DELETE") {
      await fulfillJson(
        route,
        { detail: "Пользователя нельзя удалить по действующим правилам" },
        400,
      );
      return;
    }

    if (method === "GET" && path === "/admin/accountants") {
      await fulfillJson(route, accountants);
      return;
    }
    if (method === "POST" && path === "/admin/accountants") {
      const created: AccountantFixture = {
        id: Math.max(...accountants.map((accountant) => accountant.id)) + 1,
        name: String((body as { name?: unknown } | undefined)?.name ?? ""),
        is_active: true,
      };
      accountants = [...accountants, created];
      await fulfillJson(route, created, 201);
      return;
    }
    const accountantRestore = path.match(/^\/admin\/accountants\/(\d+)\/restore$/);
    if (accountantRestore && method === "POST") {
      const id = Number(accountantRestore[1]);
      accountants = accountants.map((accountant) =>
        accountant.id === id ? { ...accountant, is_active: true } : accountant,
      );
      await fulfillJson(
        route,
        accountants.find((accountant) => accountant.id === id),
      );
      return;
    }
    const accountantMatch = path.match(/^\/admin\/accountants\/(\d+)$/);
    if (accountantMatch && method === "PATCH") {
      const id = Number(accountantMatch[1]);
      const name = String((body as { name?: unknown } | undefined)?.name ?? "");
      accountants = accountants.map((accountant) =>
        accountant.id === id ? { ...accountant, name } : accountant,
      );
      await fulfillJson(
        route,
        accountants.find((accountant) => accountant.id === id),
      );
      return;
    }
    if (accountantMatch && method === "DELETE") {
      const id = Number(accountantMatch[1]);
      accountants = accountants.map((accountant) =>
        accountant.id === id ? { ...accountant, is_active: false } : accountant,
      );
      await route.fulfill({ status: 204, body: "" });
      return;
    }

    if (method === "GET" && path === "/admin/backups") {
      await fulfillJson(route, backups);
      return;
    }
    if (method === "GET" && path === "/admin/login-attempts") {
      await fulfillJson(route, attempts);
      return;
    }
    if (method === "POST" && path === "/admin/backup") {
      await fulfillJson(
        route,
        { task_id: "mock-backup-task", detail: "Задача поставлена в очередь" },
        202,
      );
      return;
    }
    if (method === "DELETE" && path.startsWith("/admin/backups/")) {
      const name = decodeURIComponent(path.slice("/admin/backups/".length));
      backups = {
        ...backups,
        results: backups.results.filter((file) => file.name !== name),
        storage: { ...backups.storage, files: Math.max(0, backups.storage.files - 1) },
      };
      await route.fulfill({ status: 204 });
      return;
    }

    await fulfillJson(route, { detail: `Нет контролируемого маршрута: ${method} ${path}` }, 404);
  });

  return {
    calls,
    users: () => users,
    accountants: () => accountants,
    backups: () => backups,
  };
}

async function signIn(page: Page, view: UiView, role: UserRole = "admin") {
  const userId = role === "admin" ? ADMIN.id : MANAGER.id;
  await page.goto("/login");
  await page.evaluate(
    ({ key, themeKey, selectedView }) => {
      window.localStorage.setItem(key, selectedView);
      window.localStorage.setItem(themeKey, "light");
    },
    { key: viewStorageKey(userId), themeKey: THEME_KEY, selectedView: view },
  );
  await page.getByLabel("Email").fill(role === "admin" ? EMAIL : MANAGER.email);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
}

async function openAdminPage(
  page: Page,
  view: UiView,
  role: UserRole = "admin",
  options: MockAdminApiOptions = {},
) {
  const api = await installMockApi(page, role, options);
  await signIn(page, view, role);
  await page.goto("/admin");
  if (role === "admin") {
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expect(page.getByRole("heading", { name: "Пользователи" })).toBeVisible();
  } else {
    await expect(page).toHaveURL(/\/$/);
    await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
  }
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  return api;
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
  await profileButton.click();
  await expect(menu).not.toBeVisible();
}

async function setUiView(page: Page, view: UiView) {
  const profileButton = page.getByRole("button", { name: "Меню профиля" });
  await profileButton.click();
  const menu = page.getByRole("menu");
  const viewSwitch = menu.getByRole("switch", { name: "Новый вид" });
  const expected = view === "new" ? "true" : "false";
  if ((await viewSwitch.getAttribute("aria-checked")) !== expected) await viewSwitch.click();
  await expect(viewSwitch).toHaveAttribute("aria-checked", expected);
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
  await expect(page.locator(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    view === "new" ? "new" : "legacy",
  );
  if (await menu.isVisible()) {
    await page.getByRole("button", { name: "Меню профиля" }).click();
    await expect(menu).not.toBeVisible();
  }
}

/** Ждёт фактического окончания CSS-переходов после смены темы, а не произвольную паузу. */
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
  expect(sizes.document, `document scrollWidth at ${width}px`).toBeLessThanOrEqual(width + 1);
  expect(sizes.body, `body scrollWidth at ${width}px`).toBeLessThanOrEqual(width + 1);
}

async function expectAdminColors(
  page: Page,
  section: "users" | "accountants" | "security",
  theme: Theme,
) {
  const selectors = {
    users: { panel: ".nv-admin-panel", heading: ".nv-admin-panel__heading h2" },
    accountants: { panel: ".nv-admin-panel", heading: ".nv-admin-panel__heading h2" },
    security: { panel: ".nv-admin-security__section", heading: ".nv-admin-security__title" },
  } as const;
  const { panel, heading } = selectors[section];
  const buttonContainer = section === "security" ? ".nv-admin-security" : ".nv-admin-panel";
  const measured = await page.evaluate(
    ({ panelSelector, headingSelector, buttonContainerSelector }) => {
      const panelElement = document.querySelector<HTMLElement>(panelSelector);
      const headingElement = document.querySelector<HTMLElement>(headingSelector);
      const tableHeader = document.querySelector<HTMLElement>(".nv-admin-table th");
      const primaryButton = document.querySelector<HTMLElement>(
        `${buttonContainerSelector} .nv-button[data-nv-variant='primary']`,
      );
      const shell = document.querySelector<HTMLElement>(".crm-app-shell");
      if (!panelElement || !headingElement || !tableHeader || !primaryButton || !shell) {
        throw new Error("Не удалось измерить новый стиль административного экрана");
      }
      const panelStyle = getComputedStyle(panelElement);
      const headingStyle = getComputedStyle(headingElement);
      const tableStyle = getComputedStyle(tableHeader);
      const buttonStyle = getComputedStyle(primaryButton);
      return {
        panelBackground: panelStyle.backgroundColor,
        panelBorder: panelStyle.borderTopColor,
        panelRadius: panelStyle.borderTopLeftRadius,
        headingColor: headingStyle.color,
        tableHeaderBackground: tableStyle.backgroundColor,
        buttonBackgroundImage: buttonStyle.backgroundImage,
        buttonColor: buttonStyle.color,
        shellBackground: getComputedStyle(shell).backgroundColor,
        bodyFont: getComputedStyle(document.body).fontFamily,
      };
    },
    { panelSelector: panel, headingSelector: heading, buttonContainerSelector: buttonContainer },
  );

  const palette =
    theme === "light"
      ? {
          background: "rgb(255, 255, 255)",
          line: "rgb(236, 234, 244)",
          heading: "rgb(23, 22, 44)",
          tableHeader: "rgb(251, 250, 254)",
          shell: "rgb(247, 246, 251)",
        }
      : {
          background: "rgb(23, 25, 35)",
          line: "rgb(38, 42, 59)",
          heading: "rgb(238, 236, 248)",
          tableHeader: "rgb(27, 29, 42)",
          shell: "rgb(15, 16, 23)",
        };

  expect(measured.panelBackground).toBe(palette.background);
  expect(measured.panelBorder).toBe(palette.line);
  const viewportWidth = await page.evaluate(() => window.innerWidth);
  expect(measured.panelRadius).toBe(viewportWidth <= 680 ? "12px" : "14px");
  expect(measured.headingColor).toBe(palette.heading);
  expect(measured.tableHeaderBackground).toBe(palette.tableHeader);
  expect(measured.buttonBackgroundImage).toContain("linear-gradient");
  expect(measured.buttonColor).toBe("rgb(255, 255, 255)");
  expect(measured.shellBackground).toBe(palette.shell);
  expect(measured.bodyFont).toContain("Inter Variable");
}

async function readAdminMessageStyles(element: Locator) {
  return element.evaluate((node) => {
    const style = getComputedStyle(node);
    const probe = document.createElement("div");
    probe.style.position = "fixed";
    probe.style.visibility = "hidden";
    probe.style.border = "1px solid color-mix(in srgb, var(--nv-danger) 23%, transparent)";
    document.body.append(probe);
    const dangerBorderColor = getComputedStyle(probe).borderTopColor;
    probe.remove();
    return {
      dangerBorderColor,
      color: style.color,
      backgroundColor: style.backgroundColor,
      borderColor: style.borderTopColor,
      borderStyle: style.borderTopStyle,
      borderWidth: style.borderTopWidth,
      borderRadius: style.borderTopLeftRadius,
      paddingTop: style.paddingTop,
      paddingRight: style.paddingRight,
      fontSize: style.fontSize,
      lineHeight: style.lineHeight,
      marginTop: style.marginTop,
      marginRight: style.marginRight,
      marginBottom: style.marginBottom,
      marginLeft: style.marginLeft,
    };
  });
}

async function expectLegacyAcceptedBase(
  page: Page,
  section: "users" | "accountants" | "security",
  theme: Theme,
  width: number,
) {
  await expect(page.locator("html")).toHaveAttribute("data-ui", "old");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");
  await expect(page.locator(".nv-shell-sidebar")).toHaveCount(0);

  const measured = await page.evaluate((activeSection) => {
    const selectors = {
      users: {
        heading: ".nv-admin-panel__heading h2",
        tableHeader: ".nv-admin-table--users thead",
      },
      accountants: {
        heading: ".nv-admin-panel__heading h2",
        tableHeader: ".nv-admin-table--accountants thead",
      },
      security: {
        heading: ".nv-admin-security__heading h2",
        tableHeader: ".nv-admin-table--attempts thead",
      },
    } as const;
    const aside = document.querySelector<HTMLElement>(".nv-admin-page__aside");
    const shell = document.querySelector<HTMLElement>(".crm-app-shell");
    const heading = document.querySelector<HTMLElement>(selectors[activeSection].heading);
    const tableHeader = document.querySelector<HTMLElement>(selectors[activeSection].tableHeader);
    if (!aside || !shell || !heading || !tableHeader) {
      throw new Error("Не удалось измерить legacy-базу административного раздела");
    }
    const asideStyle = getComputedStyle(aside);
    const headingStyle = getComputedStyle(heading);
    return {
      bodyBackground: getComputedStyle(document.body).backgroundColor,
      bodyColor: getComputedStyle(document.body).color,
      bodyFont: getComputedStyle(document.body).fontFamily,
      shellBackground: getComputedStyle(shell).backgroundColor,
      asideBackground: asideStyle.backgroundColor,
      asideBorder: asideStyle.borderRightColor,
      asideWidth: aside.getBoundingClientRect().width,
      tableHeaderBackground: getComputedStyle(tableHeader).backgroundColor,
      tableHeaderColor: getComputedStyle(tableHeader).color,
      headingColor: headingStyle.color,
      headingSize: headingStyle.fontSize,
    };
  }, section);
  const base = ACCEPTED_LEGACY_BASE[theme];

  expect(measured.bodyBackground, `legacy body background at ${width}px`).toBe(base.background);
  expect(measured.bodyColor).toBe(base.text);
  expect(measured.bodyFont).toContain("Arial");
  expect(measured.shellBackground).toBe(base.background);
  expect(measured.asideBackground).toBe(base.surface);
  expect(measured.asideBorder).toBe(base.border);
  expect(measured.asideWidth).toBe(192);
  expect(measured.tableHeaderBackground).toBe(base.background);
  expect(measured.tableHeaderColor).toBe(base.muted);
  expect(measured.headingColor).toBe(base.text);
  expect(measured.headingSize).toBe("18px");
}

async function expectDialogAccessible(
  page: Page,
  trigger: Locator,
  dialogName: string,
  firstFocusable: Locator,
  lastFocusable: Locator,
  theme: Theme,
) {
  await trigger.click();
  const dialog = page.getByRole("dialog", { name: dialogName });
  await expect(dialog).toBeVisible();
  await expect(dialog).toHaveAttribute("aria-modal", "true");
  await expect(firstFocusable).toBeFocused();

  const geometry = await dialog.evaluate((panel) => {
    const bounds = panel.getBoundingClientRect();
    const panelStyle = getComputedStyle(panel);
    const backdropStyle = getComputedStyle(panel.parentElement!);
    return {
      left: bounds.left,
      top: bounds.top,
      right: bounds.right,
      bottom: bounds.bottom,
      width: bounds.width,
      height: bounds.height,
      background: panelStyle.backgroundColor,
      border: panelStyle.borderTopColor,
      radius: panelStyle.borderTopLeftRadius,
      shadow: panelStyle.boxShadow,
      backdrop: backdropStyle.backgroundColor,
      blur: backdropStyle.backdropFilter,
      scrollHeight: panel.scrollHeight,
      clientHeight: panel.clientHeight,
    };
  });
  const viewport = await page.evaluate(() => ({ width: innerWidth, height: innerHeight }));
  expect(geometry.left).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.top).toBeGreaterThanOrEqual(-0.5);
  expect(geometry.right).toBeLessThanOrEqual(viewport.width + 0.5);
  expect(geometry.bottom).toBeLessThanOrEqual(viewport.height + 0.5);
  expect(geometry.width).toBeGreaterThan(0);
  expect(geometry.height).toBeGreaterThan(0);
  expect(geometry.background).toBe(theme === "dark" ? "rgb(23, 25, 35)" : "rgb(255, 255, 255)");
  expect(geometry.border).toBe(theme === "dark" ? "rgb(38, 42, 59)" : "rgb(236, 234, 244)");
  expect(geometry.radius).toBe("18px");
  expect(geometry.shadow).not.toBe("none");
  expect(geometry.blur).toContain("4px");
  expect(geometry.scrollHeight).toBeLessThanOrEqual(geometry.clientHeight + 1);

  await firstFocusable.focus();
  await page.keyboard.press("Shift+Tab");
  await expect(lastFocusable).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(firstFocusable).toBeFocused();
  await page.locator(".nv-modal-backdrop").click({ position: { x: 2, y: 2 } });
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).not.toBeVisible();
  await expect(trigger).toBeFocused();
}

async function expectKeyboardScrollable(page: Page, region: Locator) {
  await region.evaluate((element) => {
    element.scrollTop = 0;
    element.scrollLeft = 0;
  });
  await region.focus();
  await page.keyboard.press("ArrowDown");
  await expect.poll(() => region.evaluate((element) => element.scrollTop)).toBeGreaterThan(0);
  await region.evaluate((element) => {
    element.scrollTop = 0;
  });
}

async function expectHorizontallyKeyboardScrollable(page: Page, region: Locator) {
  const dimensions = await region.evaluate((element) => ({
    scrollWidth: element.scrollWidth,
    clientWidth: element.clientWidth,
    overflowX: getComputedStyle(element).overflowX,
  }));
  expect(dimensions.scrollWidth).toBeGreaterThan(dimensions.clientWidth);
  expect(["auto", "scroll"]).toContain(dimensions.overflowX);
  await region.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await region.focus();
  await page.keyboard.press("ArrowRight");
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await page.keyboard.press("ArrowLeft");
  await expect.poll(() => region.evaluate((element) => element.scrollLeft)).toBeLessThanOrEqual(1);
}

async function expectActiveAdminLink(page: Page, label: string) {
  await expect(page.getByRole("link", { name: label, exact: true })).toHaveAttribute(
    "aria-current",
    "page",
  );
}

async function visitAdminSection(page: Page, label: string, heading: string) {
  const link = page.getByRole("link", { name: label, exact: true });
  if ((await link.getAttribute("aria-current")) !== "page") await link.click();
  await expect(page.getByRole("heading", { name: heading, exact: true })).toBeVisible();
  await expectActiveAdminLink(page, label);
}

for (const view of UI_VIEWS) {
  test(`админские маршруты и действия безопасны в виде «${view}»`, async ({ page }) => {
    const api = await openAdminPage(page, view);
    await expect(page.locator("html")).toHaveAttribute("data-ui", view);
    await expectActiveAdminLink(page, "Пользователи");

    const directRoutes = [
      { path: "/admin/users", label: "Пользователи", heading: "Пользователи" },
      { path: "/admin/accountants", label: "Бухгалтеры", heading: "Бухгалтеры" },
      { path: "/admin/security", label: "Безопасность", heading: "Бэкапы" },
    ] as const;
    for (const route of directRoutes) {
      await page.goto(route.path);
      await expect(page.getByRole("heading", { name: route.heading, exact: true })).toBeVisible();
      await expectActiveAdminLink(page, route.label);
      await expect(page.locator("html")).toHaveAttribute("data-ui", view);

      await page.reload();
      await expect(page.getByRole("heading", { name: route.heading, exact: true })).toBeVisible();
      await expectActiveAdminLink(page, route.label);
      await expect(page.locator("html")).toHaveAttribute("data-ui", view);
    }

    // Перезапускаем историю от пользователей, затем сверяем и Back, и Forward.
    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { name: "Пользователи", exact: true })).toBeVisible();
    await expectActiveAdminLink(page, "Пользователи");
    await visitAdminSection(page, "Бухгалтеры", "Бухгалтеры");
    await expect(page).toHaveURL(/\/admin\/accountants$/);
    await visitAdminSection(page, "Безопасность", "Бэкапы");
    await expect(page).toHaveURL(/\/admin\/security$/);
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/accountants$/);
    await expectActiveAdminLink(page, "Бухгалтеры");
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expectActiveAdminLink(page, "Пользователи");
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/accountants$/);
    await expectActiveAdminLink(page, "Бухгалтеры");
    await page.goForward();
    await expect(page).toHaveURL(/\/admin\/security$/);
    await expectActiveAdminLink(page, "Безопасность");
    await page.goBack();
    await page.goBack();
    await expect(page).toHaveURL(/\/admin\/users$/);
    await expectActiveAdminLink(page, "Пользователи");

    const managerRow = page.getByRole("row", { name: /manager@example\.test/ });
    await managerRow.getByRole("button", { name: "Изменить" }).click();
    const editDialog = page.getByRole("dialog", { name: "Карточка сотрудника" });
    await expect(editDialog.getByLabel("Новый пароль (пусто = не менять)")).toHaveValue("");
    await editDialog.getByRole("button", { name: "Сохранить" }).click();
    await expect(editDialog).not.toBeVisible();
    const patchCall = api.calls.find(
      (call) => call.method === "PATCH" && call.path === "/admin/users/2",
    );
    expect(patchCall?.body).toEqual({
      email: "manager@example.test",
      first_name: "Пётр",
      last_name: "Петров",
      role: "manager",
    });
    expect(patchCall?.body).not.toHaveProperty("password");
    expect(patchCall?.body).not.toHaveProperty("is_active");

    const createTrigger = page.getByRole("button", { name: "Создать", exact: true });
    await createTrigger.click();
    const createDialog = page.getByRole("dialog", { name: "Карточка сотрудника" });
    await createDialog.getByLabel("Email").fill("new-browser-user@example.test");
    await createDialog.getByLabel("Имя").fill("Новый");
    await createDialog.getByLabel("Фамилия").fill("Сотрудник");
    await createDialog.getByLabel("Пароль").fill("Secret123");
    await createDialog.getByRole("button", { name: "Создать" }).click();
    await expect(page.getByText("new-browser-user@example.test")).toBeVisible();
    expect(
      api.calls.find((call) => call.method === "POST" && call.path === "/admin/users")?.body,
    ).toEqual({
      email: "new-browser-user@example.test",
      first_name: "Новый",
      last_name: "Сотрудник",
      role: "manager",
      password: "Secret123",
    });

    const updatedManagerRow = page.getByRole("row", { name: /manager@example\.test/ });
    page.once("dialog", async (dialog) => {
      expect(dialog.message()).toBe("Удалить manager@example.test?");
      await dialog.dismiss();
    });
    await updatedManagerRow.getByRole("button", { name: "Удалить" }).click();
    expect(
      api.calls.some((call) => call.method === "DELETE" && call.path === "/admin/users/2"),
    ).toBe(false);
    page.once("dialog", async (dialog) => dialog.accept());
    await updatedManagerRow.getByRole("button", { name: "Удалить" }).click();
    await expect(page.getByRole("alert")).toContainText(
      "Пользователя нельзя удалить по действующим правилам",
    );
    expect(
      api.calls.some((call) => call.method === "DELETE" && call.path === "/admin/users/2"),
    ).toBe(true);

    await visitAdminSection(page, "Бухгалтеры", "Бухгалтеры");
    const accountantRow = page.getByRole("row", { name: new RegExp(ACCOUNTANT_NAME) });
    await accountantRow.getByRole("button", { name: "Удалить" }).click();
    const archiveDialog = page.getByRole("dialog", { name: "Удаление бухгалтера" });
    await expect(archiveDialog.getByText(/останется в карточках/)).toBeVisible();
    await archiveDialog.getByRole("button", { name: "Отмена" }).click();
    expect(
      api.calls.some((call) => call.method === "DELETE" && call.path === "/admin/accountants/1"),
    ).toBe(false);

    await accountantRow.getByRole("button", { name: "Удалить" }).click();
    await page
      .getByRole("dialog", { name: "Удаление бухгалтера" })
      .getByRole("button", { name: "Удалить" })
      .click();
    await expect(accountantRow.getByText("Неактивен")).toBeVisible();
    await accountantRow.getByRole("button", { name: "Восстановить" }).click();
    await expect(accountantRow.getByText("Активен")).toBeVisible();
    expect(api.accountants().find((accountant) => accountant.id === 1)?.is_active).toBe(true);

    await visitAdminSection(page, "Безопасность", "Бэкапы");
    await page.getByRole("button", { name: `Удалить ${BACKUP_NAME}` }).click();
    const backupDialog = page.getByRole("dialog", { name: "Удаление резервной копии" });
    await expect(backupDialog.getByText(new RegExp(BACKUP_NAME))).toBeVisible();
    await backupDialog.getByRole("button", { name: "Отмена" }).click();
    expect(
      api.calls.some((call) => call.method === "DELETE" && call.path.startsWith("/admin/backups/")),
    ).toBe(false);
    expect(api.backups().results.some((file) => file.name === BACKUP_NAME)).toBe(true);
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`пользователи: computed styles загрузки и ошибки (${theme})`, async ({ page }) => {
    let releaseUsersResponse!: () => void;
    const usersResponseGate = new Promise<void>((resolve) => {
      releaseUsersResponse = resolve;
    });
    const api = await openAdminPage(page, "new", "admin", {
      usersResponse: {
        gate: usersResponseGate,
        status: 503,
        body: { detail: "Сервис пользователей временно недоступен" },
      },
    });

    const loadingMessage = page.locator(".nv-admin-panel__query-status");
    await expect(loadingMessage).toHaveText("Загрузка пользователей…");
    await expect(loadingMessage).toBeVisible();
    expect(api.calls.some((call) => call.method === "GET" && call.path === "/admin/users")).toBe(
      true,
    );

    await setTheme(page, theme);
    await waitForCssTransitions(page);
    const loadingStyles = await readAdminMessageStyles(loadingMessage);
    const statusPalette =
      theme === "light"
        ? {
            color: "rgb(110, 107, 133)",
            backgroundColor: "rgb(251, 250, 254)",
            borderColor: "rgb(236, 234, 244)",
          }
        : {
            color: "rgb(168, 164, 190)",
            backgroundColor: "rgb(27, 29, 42)",
            borderColor: "rgb(38, 42, 59)",
          };
    expect(loadingStyles).toMatchObject({
      ...statusPalette,
      borderStyle: "solid",
      borderWidth: "1px",
      borderRadius: "10px",
      paddingTop: "8px",
      paddingRight: "10px",
      fontSize: "11px",
      lineHeight: "16.5px",
      marginTop: "12px",
      marginRight: "18px",
      marginBottom: "12px",
      marginLeft: "18px",
    });

    releaseUsersResponse();
    const errorMessage = page.locator(".nv-admin-panel__query-error");
    await expect(errorMessage).toHaveText("Не удалось загрузить пользователей.");
    await expect(errorMessage).toBeVisible();
    await expect(loadingMessage).toHaveCount(0);
    await expect(page.getByText("Список пользователей пуст")).toHaveCount(0);

    const errorStyles = await readAdminMessageStyles(errorMessage);
    const errorPalette =
      theme === "light"
        ? {
            color: "rgb(229, 72, 77)",
            backgroundColor: "rgb(255, 233, 236)",
          }
        : {
            color: "rgb(255, 123, 129)",
            backgroundColor: "rgb(43, 22, 28)",
          };
    expect(errorStyles).toMatchObject({
      ...errorPalette,
      borderColor: errorStyles.dangerBorderColor,
      borderStyle: "solid",
      borderWidth: "1px",
      borderRadius: "10px",
      paddingTop: "8px",
      paddingRight: "10px",
      fontSize: "11px",
      lineHeight: "16.5px",
      marginTop: "12px",
      marginRight: "18px",
      marginBottom: "12px",
      marginLeft: "18px",
    });
  });
}

for (const theme of ["light", "dark"] as const) {
  test(`администрирование: размеры, темы, таблицы и окна (${theme})`, async ({ page }) => {
    test.setTimeout(180_000);
    await openAdminPage(page, "new");
    await page.setViewportSize(VIEWPORTS[0]);

    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await setTheme(page, theme);
      await waitForCssTransitions(page);
      await expect(page.locator("html")).toHaveAttribute("data-ui", "new");

      await visitAdminSection(page, "Пользователи", "Пользователи");
      await expectAdminColors(page, "users", theme);
      await expect(page.getByText(createLongFixtureText("very.long.address", 5))).toBeVisible();
      await expectNoPageOverflow(page, viewport.width);

      if (viewport.width === 1280 && viewport.height === 720) {
        await expectKeyboardScrollable(page, page.locator('[data-admin-table="users"]'));
      }
      if (viewport.width === 390 && viewport.height === 720) {
        await expectHorizontallyKeyboardScrollable(
          page,
          page.locator('[data-admin-table="users"]'),
        );
      }

      const createUser = page.getByRole("button", { name: "Создать", exact: true });
      const userDialog = page.getByRole("dialog", { name: "Карточка сотрудника" });
      await expectDialogAccessible(
        page,
        createUser,
        "Карточка сотрудника",
        userDialog.getByLabel("Email"),
        userDialog.getByRole("button", { name: "Отмена" }),
        theme,
      );
      await expectNoPageOverflow(page, viewport.width);

      await visitAdminSection(page, "Бухгалтеры", "Бухгалтеры");
      await expectAdminColors(page, "accountants", theme);
      await expect(
        page.getByText(createLongFixtureText("ОченьдлинноеФИОБухгалтера", 8)),
      ).toBeVisible();
      await expectNoPageOverflow(page, viewport.width);

      if (viewport.width === 1280 && viewport.height === 720) {
        await expectKeyboardScrollable(page, page.locator('[data-admin-table="accountants"]'));
      }
      if (viewport.width === 390 && viewport.height === 720) {
        await expectHorizontallyKeyboardScrollable(
          page,
          page.locator('[data-admin-table="accountants"]'),
        );
      }

      const addAccountant = page.getByRole("button", { name: "Добавить бухгалтера" });
      const accountantDialog = page.getByRole("dialog", { name: "Добавление бухгалтера" });
      await expectDialogAccessible(
        page,
        addAccountant,
        "Добавление бухгалтера",
        accountantDialog.getByLabel("ФИО"),
        accountantDialog.getByRole("button", { name: "Отмена" }),
        theme,
      );

      const activeAccountantRow = page.getByRole("row", { name: new RegExp(ACCOUNTANT_NAME) });
      const deleteAccountant = activeAccountantRow.getByRole("button", { name: "Удалить" });
      const archiveDialog = page.getByRole("dialog", { name: "Удаление бухгалтера" });
      await expectDialogAccessible(
        page,
        deleteAccountant,
        "Удаление бухгалтера",
        archiveDialog.getByRole("button", { name: "Отмена" }),
        archiveDialog.getByRole("button", { name: "Удалить" }),
        theme,
      );
      await expectNoPageOverflow(page, viewport.width);

      await visitAdminSection(page, "Безопасность", "Бэкапы");
      await expectAdminColors(page, "security", theme);
      await expect(
        page.getByText(createLongFixtureText("unknown-user-long-name", 5)),
      ).toBeVisible();
      await expectNoPageOverflow(page, viewport.width);

      if (viewport.width === 1280 && viewport.height === 720) {
        await expectKeyboardScrollable(page, page.locator('[data-admin-table="attempts"]'));
      }
      if (viewport.width === 390 && viewport.height === 720) {
        await expectHorizontallyKeyboardScrollable(
          page,
          page.locator('[data-admin-table="attempts"]'),
        );
      }

      const deleteBackup = page.getByRole("button", { name: `Удалить ${BACKUP_NAME}` });
      const backupDialog = page.getByRole("dialog", { name: "Удаление резервной копии" });
      await expectDialogAccessible(
        page,
        deleteBackup,
        "Удаление резервной копии",
        backupDialog.getByRole("button", { name: "Отмена" }),
        backupDialog.getByRole("button", { name: "Удалить" }),
        theme,
      );
      await expectNoPageOverflow(page, viewport.width);
    }

    // В каждом размере и теме legacy остаётся точным контролем принятой базы #7.
    await setUiView(page, "old");
    await waitForCssTransitions(page);
    for (const viewport of VIEWPORTS) {
      await page.setViewportSize(viewport);
      await expect(page.locator("html")).toHaveAttribute("data-ui", "old");

      await visitAdminSection(page, "Пользователи", "Пользователи");
      await expectLegacyAcceptedBase(page, "users", theme, viewport.width);
      await expect(page.getByText(createLongFixtureText("very.long.address", 5))).toBeVisible();

      await visitAdminSection(page, "Бухгалтеры", "Бухгалтеры");
      await expectLegacyAcceptedBase(page, "accountants", theme, viewport.width);
      await expect(
        page.getByText(createLongFixtureText("ОченьдлинноеФИОБухгалтера", 8)),
      ).toBeVisible();

      await visitAdminSection(page, "Безопасность", "Бэкапы");
      await expectLegacyAcceptedBase(page, "security", theme, viewport.width);
      await expect(
        page.getByText(createLongFixtureText("unknown-user-long-name", 5)),
      ).toBeVisible();
    }
    await setUiView(page, "new");
    await waitForCssTransitions(page);
  });
}

for (const view of UI_VIEWS) {
  test(`менеджер не загружает административные данные по прямым ссылкам в виде «${view}»`, async ({
    page,
  }) => {
    const api = await openAdminPage(page, view, "manager");
    for (const route of ["/admin/users", "/admin/accountants", "/admin/security"]) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-ui", view);

      await page.reload();
      await expect(page).toHaveURL(/\/$/);
      await expect(page.getByRole("heading", { name: "Приложения" })).toBeVisible();
      await expect(page.locator("html")).toHaveAttribute("data-ui", view);
      expect(api.calls).toEqual([]);
    }
  });
}
