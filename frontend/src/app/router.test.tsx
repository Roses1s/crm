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

it("сохраняет старый лаунчер и включает новую навигацию на защищённых маршрутах", async () => {
  localStorage.setItem("crm.ui.1.v1", "new");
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
