import { screen, waitFor } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { AccountingPage } from "./AccountingPage";
import { clearTokens, setAccessToken } from "@/shared/api/auth";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders } from "@/test/utils";

let server: FakeServer | undefined;
const previousThemeClass = document.documentElement.className;

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
  document.documentElement.className = previousThemeClass;
});

it("uses theme-aware colors instead of forcing the dark theme", async () => {
  setAccessToken("токен");
  server = startFakeApi([
    {
      path: "/auth/me",
      response: {
        id: 1,
        email: "manager@example.com",
        first_name: "Мария",
        last_name: "Петрова",
        role: "manager",
        is_active: true,
      },
    },
  ]);

  const { container } = renderWithProviders(<AccountingPage />, { route: "/accounting" });

  expect(await screen.findByRole("heading", { name: "Бухгалтерия" })).toBeVisible();
  const page = container.querySelector("[data-accounting-page]");
  expect(page).toHaveClass("bg-odoo-bg", "text-odoo-text");
  expect(container.querySelector(".bg-odoo-dark")).not.toBeInTheDocument();
  const hasHardcodedLightText = [...container.querySelectorAll<HTMLElement>("[class]")].some(
    (element) => element.classList.contains("text-white/50"),
  );
  expect(hasHardcodedLightText).toBe(false);
  expect(screen.getByText("Счета-фактуры для клиентов").parentElement?.parentElement).toHaveClass(
    "bg-odoo-surface",
    "border-odoo-border-light",
  );
});

it("в новом виде помещает бухгалтерию в общую верхнюю строку без второго заголовка", async () => {
  setAccessToken("токен");
  localStorage.setItem("crm.ui.1.v1", "new");
  server = startFakeApi([
    {
      path: "/auth/me",
      response: {
        id: 1,
        email: "manager@example.com",
        first_name: "Мария",
        last_name: "Петрова",
        role: "manager",
        is_active: true,
      },
    },
  ]);

  const { container } = renderWithProviders(<AccountingPage />, { route: "/accounting" });

  await waitFor(() =>
    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new"),
  );
  const toolbarTitle = container.querySelector(".nv-control-panel__title")!;
  expect(toolbarTitle).toHaveTextContent("Бухгалтерия");
  expect(toolbarTitle).toBeVisible();
  expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  expect(container.querySelectorAll(".nv-control-panel")).toHaveLength(1);
  expect(container.querySelector(".nv-control-panel--new-only")).toBeVisible();
  expect(container.querySelector("[data-accounting-page] h1")).not.toBeInTheDocument();
});
