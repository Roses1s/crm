import type { ReactElement } from "react";

import { AppShell } from "@/app/layout/AppShell";
import { uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { renderWithProviders } from "@/test/utils";
import type { User } from "@/shared/types";

export const ADMIN_TEST_USER: User = {
  id: 1,
  email: "admin@example.com",
  first_name: "Админ",
  last_name: "Админов",
  role: "admin",
  is_active: true,
};

export const MANAGER_TEST_USER: User = {
  id: 2,
  email: "manager@example.com",
  first_name: "Пётр",
  last_name: "Петров",
  role: "manager",
  is_active: true,
};

export function authRoute(user: User = ADMIN_TEST_USER) {
  return { path: "/auth/me", response: user } as const;
}

export function setTestUiView(userId: number, view: UiView): void {
  window.localStorage.setItem(uiViewStorageKey(userId), view);
}

export function renderAdminPage(
  page: ReactElement,
  {
    view = "old",
    route = "/admin/users",
    user = ADMIN_TEST_USER,
  }: { view?: UiView; route?: string; user?: User } = {},
) {
  // Задаём ровно то же пользовательское предпочтение, которое читает Navbar.
  setTestUiView(user.id, view);
  return renderWithProviders(<AppShell>{page}</AppShell>, { route });
}
