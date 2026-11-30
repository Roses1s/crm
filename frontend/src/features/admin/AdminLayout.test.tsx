/**
 * Бэкенд и так отклоняет admin-ручки для не-админа (403) — это настоящая
 * защита. Клиентский редирект должен сработать до монтирования дочерних
 * страниц и их административных запросов.
 */
import { screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Navigate, Route, Routes } from "react-router-dom";

import { AppShell } from "@/app/layout/AppShell";
import { AdminLayout } from "./AdminLayout";
import { UsersPage } from "./UsersPage";
import { uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { ADMIN_TEST_USER, authRoute, MANAGER_TEST_USER, setTestUiView } from "@/test/admin";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders } from "@/test/utils";

const UI_VIEWS: readonly UiView[] = ["old", "new"];
let server: FakeServer | undefined;
afterEach(() => {
  server?.restore();
  server = undefined;
});

function renderAdminRoute({
  route,
  view,
  profile = ADMIN_TEST_USER,
}: {
  route: string;
  view: UiView;
  profile?: typeof ADMIN_TEST_USER;
}) {
  setTestUiView(profile.id, view);
  return renderWithProviders(
    <Routes>
      <Route
        path="/"
        element={
          <AppShell>
            <div>Главная</div>
          </AppShell>
        }
      />
      <Route path="/admin" element={<AdminLayout />}>
        <Route index element={<Navigate to="users" replace />} />
        <Route path="users" element={<UsersPage />} />
        <Route path="accountants" element={<div>Бухгалтеры страницы</div>} />
        <Route path="security" element={<div>Безопасность страницы</div>} />
      </Route>
    </Routes>,
    { route },
  );
}

for (const view of UI_VIEWS) {
  describe(`Маршруты администрирования — вид «${view}»`, () => {
    it("админ открывает прямую ссылку и /admin ведёт в раздел пользователей", async () => {
      server = startFakeApi([authRoute(), { path: "/admin/users", response: [] }]);
      renderAdminRoute({ route: "/admin/users", view });

      expect(await screen.findByText("Панель управления")).toBeVisible();
      expect(await screen.findByRole("link", { name: /Бухгалтеры/ })).toBeVisible();
      expect(await screen.findByRole("heading", { name: "Пользователи" })).toBeVisible();
      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
      expect(window.localStorage.getItem(uiViewStorageKey(ADMIN_TEST_USER.id))).toBe(view);
      expect(server?.called("GET", "/admin/users")).toBe(true);
    });

    it("корневой /admin перенаправляет на раздел пользователей", async () => {
      server = startFakeApi([authRoute(), { path: "/admin/users", response: [] }]);
      renderAdminRoute({ route: "/admin", view });

      expect(await screen.findByRole("heading", { name: "Пользователи" })).toBeVisible();
      expect(server?.called("GET", "/admin/users")).toBe(true);
      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
    });

    it("менеджер уходит до запросов дочерних административных данных", async () => {
      server = startFakeApi([
        authRoute(MANAGER_TEST_USER),
        { path: "/admin/users", response: [] },
        { path: "/admin/accountants", response: [] },
        { path: "/admin/backups", response: {} },
        { path: "/admin/login-attempts", response: [] },
      ]);
      renderAdminRoute({
        route: "/admin/users",
        view,
        profile: MANAGER_TEST_USER,
      });

      expect(await screen.findByText("Главная")).toBeVisible();
      expect(screen.queryByText("Панель управления")).not.toBeInTheDocument();
      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
      expect(window.localStorage.getItem(uiViewStorageKey(MANAGER_TEST_USER.id))).toBe(view);
      expect(server?.calls.filter((call) => call.url.includes("/api/v1/admin/"))).toEqual([]);
    });
  });
}
