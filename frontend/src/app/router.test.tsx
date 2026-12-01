import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";

import { startFakeApi, type FakeServer } from "@/test/fake-api";

const ADMIN = {
  id: 1,
  email: "admin@example.com",
  first_name: "Анна",
  last_name: "Администратор",
  role: "admin",
  is_active: true,
};

const EMPTY_PAGE = { count: 0, next: null, previous: null, results: [] };

const ADMIN_APPS = [
  {
    id: 1,
    slug: "crm",
    name: "CRM",
    description: "Лиды и воронка продаж",
    icon: "Kanban",
    route: "/crm",
    min_role: "manager",
  },
  {
    id: 2,
    slug: "admin",
    name: "Администрирование",
    description: "Пользователи и безопасность",
    icon: "Settings",
    route: "/admin",
    min_role: "admin",
  },
];

let server: FakeServer | undefined;
let modules: AppModules | undefined;

afterEach(() => {
  modules?.cleanup();
  modules = undefined;
  server?.restore();
  server = undefined;
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
  window.history.replaceState({}, "", "/");
});

async function loadModules() {
  // router.tsx создаёт настоящий BrowserRouter на уровне модуля и считывает
  // текущий URL при создании. Задаём начальный путь перед импортом.
  vi.resetModules();
  const rtl = await import("@testing-library/react");
  const { AppRouter } = await import("@/app/router");
  const { Providers } = await import("@/app/providers");
  const auth = await import("@/shared/api/auth");
  const loaded = { ...rtl, AppRouter, Providers, auth };
  modules = loaded;
  return loaded;
}

type AppModules = Awaited<ReturnType<typeof loadModules>>;

function renderApp(app: AppModules) {
  return app.render(
    <app.Providers>
      <app.AppRouter />
    </app.Providers>,
  );
}

it("игнорирует старое предпочтение, сохраняя legacy-лаунчер и новую навигацию", async () => {
  localStorage.setItem("crm.ui.1.v1", "old");
  window.history.replaceState({}, "", "/unknown-page");
  server = startFakeApi([
    { path: "/auth/me", response: ADMIN },
    { path: "/launcher/apps", response: ADMIN_APPS },
    { path: "/admin/users", response: [] },
  ]);

  const app = await loadModules();
  app.auth.setAccessToken("тестовый-токен");
  const rendered = app.render(
    <app.Providers>
      <app.AppRouter />
    </app.Providers>,
  );

  const launcherHeading = await app.screen.findByRole("heading", { name: "Приложения" });
  expect(launcherHeading).toBeVisible();
  expect(window.location.pathname).toBe("/");
  expect(document.documentElement).toHaveAttribute("data-ui", "new");
  const legacyNavigation = rendered.container.querySelector("nav");
  expect(legacyNavigation).not.toBeNull();
  expect(app.within(legacyNavigation!).getByRole("link", { name: "CRM" })).toHaveAttribute(
    "href",
    "/crm",
  );
  expect(
    app.screen.queryByRole("navigation", { name: "Основные разделы" }),
  ).not.toBeInTheDocument();
  expect(rendered.container.querySelector(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    "legacy",
  );

  const user = userEvent.setup();
  const adminApp = await app.screen.findByRole("link", { name: /^Администрирование/ });
  await user.click(adminApp);

  expect(await app.screen.findByRole("heading", { name: "Пользователи" })).toBeVisible();
  expect(window.location.pathname).toBe("/admin/users");
  expect(rendered.container.querySelector(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    "new",
  );
  const primaryNavigation = app.screen.getByRole("navigation", { name: "Основные разделы" });
  expect(
    app.within(primaryNavigation).getByRole("link", { name: "Администрирование" }),
  ).toHaveAttribute("aria-current", "page");
  expect(server?.called("GET", "/admin/users")).toBe(true);
}, 15_000);

it("защищённый /crm2 игнорирует старое предпочтение и сохраняет адрес CRM", async () => {
  const search = "?search=fixture&view=list&board=2";
  localStorage.setItem("crm.ui.1.v1", "old");
  window.history.replaceState({}, "", `/crm2${search}#results`);
  server = startFakeApi([
    { path: "/auth/me", response: ADMIN },
    { path: "/crm/stages", response: [] },
    { path: "/crm/leads", response: EMPTY_PAGE },
  ]);

  const app = await loadModules();
  app.auth.setAccessToken("токен-входа");
  const rendered = renderApp(app);

  expect(await app.screen.findByRole("navigation", { name: "Основные разделы" })).toBeVisible();
  expect(window.location.pathname).toBe("/crm");
  expect(window.location.search).toBe(search);
  expect(window.location.hash).toBe("#results");
  expect(document.documentElement).toHaveAttribute("data-ui", "new");
  expect(localStorage.getItem("crm.ui.1.v1")).toBe("old");
  expect(rendered.container.querySelector(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    "new",
  );

  await app.waitFor(() => {
    expect(
      server?.calls.some((call) => call.method === "GET" && call.url.includes("/crm/leads?")),
    ).toBe(true);
  });
  const listRequest = server?.calls.find(
    (call) => call.method === "GET" && call.url.includes("/crm/leads?"),
  );
  expect(listRequest).toBeDefined();
  const query = new URL(listRequest!.url, "http://crm.test").searchParams;
  expect(query.get("search")).toBe("fixture");
  expect(query.get("assigned_to")).toBe("2");
  expect(query.get("page_size")).toBe("80");
  expect(server?.calls.some((call) => call.url.includes("crm2."))).toBe(false);
}, 15_000);

it("/crm2 ждёт успешного профиля перед переходом и не записывает вид", async () => {
  window.history.replaceState({}, "", "/crm2?search=wait&view=list&board=2");
  server = startFakeApi([
    { path: "/auth/me", response: ADMIN },
    { path: "/crm/stages", response: [] },
    { path: "/crm/leads", response: EMPTY_PAGE },
  ]);
  let releaseProfile: () => void = () => {};
  const profileGate = new Promise<void>((resolve) => {
    releaseProfile = resolve;
  });
  const innerFetch = globalThis.fetch;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("/auth/me")) await profileGate;
    return innerFetch(input, init);
  });

  const app = await loadModules();
  app.auth.setAccessToken("токен-входа");
  renderApp(app);

  expect(app.screen.getByText("Загрузка…")).toBeVisible();
  expect(window.location.pathname).toBe("/crm2");
  expect(localStorage.getItem("crm.ui.1.v1")).toBeNull();
  expect(
    app.screen.queryByRole("navigation", { name: "Основные разделы" }),
  ).not.toBeInTheDocument();

  releaseProfile();
  expect(await app.screen.findByRole("navigation", { name: "Основные разделы" })).toBeVisible();
  expect(window.location.pathname).toBe("/crm");
  expect(window.location.search).toBe("?search=wait&view=list&board=2");
  expect(localStorage.getItem("crm.ui.1.v1")).toBeNull();
}, 15_000);

it("ошибка профиля оставляет /crm2 безопасно и повторная попытка продолжает переход", async () => {
  window.history.replaceState({}, "", "/crm2?search=retry&view=kanban&board=7");
  let profileAttempts = 0;
  server = startFakeApi([
    {
      path: "/auth/me",
      response: () => {
        profileAttempts += 1;
        return new Response(JSON.stringify(profileAttempts === 1 ? { detail: "Сбой" } : ADMIN), {
          status: profileAttempts === 1 ? 503 : 200,
          headers: { "Content-Type": "application/json" },
        });
      },
    },
    { path: "/crm/stages", response: [] },
  ]);

  const app = await loadModules();
  app.auth.setAccessToken("токен-входа");
  renderApp(app);

  expect(await app.screen.findByRole("alert")).toHaveTextContent(
    "Не удалось загрузить профиль. Повторите попытку позже.",
  );
  expect(window.location.pathname).toBe("/crm2");
  expect(window.location.search).toBe("?search=retry&view=kanban&board=7");
  expect(localStorage.getItem("crm.ui.1.v1")).toBeNull();

  await userEvent.setup().click(app.screen.getByRole("button", { name: "Повторить" }));
  expect(await app.screen.findByRole("navigation", { name: "Основные разделы" })).toBeVisible();
  expect(window.location.pathname).toBe("/crm");
  expect(window.location.search).toBe("?search=retry&view=kanban&board=7");
  expect(localStorage.getItem("crm.ui.1.v1")).toBeNull();
  expect(profileAttempts).toBe(2);
}, 15_000);

it("при отказе хранилища всё равно открывает настоящую CRM в новом виде", async () => {
  localStorage.setItem("crm.ui.1.v1", "old");
  window.history.replaceState({}, "", "/crm2?view=kanban&board=2");
  const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("Storage is disabled", "SecurityError");
  });
  server = startFakeApi([
    { path: "/auth/me", response: ADMIN },
    { path: "/crm/stages", response: [] },
  ]);

  const app = await loadModules();
  app.auth.setAccessToken("токен-входа");
  const rendered = renderApp(app);

  await app.waitFor(() =>
    expect(rendered.container.querySelector(".crm-app-shell")).not.toBeNull(),
  );
  expect(window.location.pathname).toBe("/crm");
  expect(window.location.search).toBe("?view=kanban&board=2");
  expect(document.documentElement).toHaveAttribute("data-ui", "new");
  expect(rendered.container.querySelector(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    "new",
  );
  expect(setItem).not.toHaveBeenCalled();
  expect(localStorage.getItem("crm.ui.1.v1")).toBe("old");
}, 15_000);
