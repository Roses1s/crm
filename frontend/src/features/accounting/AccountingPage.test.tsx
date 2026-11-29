import { screen, waitFor, within } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";

import { AccountingPage } from "./AccountingPage";
import { clearTokens, setAccessToken } from "@/shared/api/auth";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders } from "@/test/utils";

let server: FakeServer | undefined;
const previousThemeClass = document.documentElement.className;
const DEVELOPMENT_DESCRIPTION =
  "Раздел в разработке — скоро здесь появятся счета, банк и кассовые операции";

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
  document.documentElement.className = previousThemeClass;
});

it("keeps the legacy accounting content and uses theme-aware colors", async () => {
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

  const legacyHeading = await screen.findByRole("heading", { name: "Бухгалтерия" });
  expect(legacyHeading).toBeVisible();
  const legacyDescription = screen.getByText(DEVELOPMENT_DESCRIPTION);
  expect(legacyDescription).toBeVisible();
  expect(legacyDescription.closest('[aria-hidden="true"]')).toBeNull();
  expect(container.querySelector(".nv-control-panel--new-only")).not.toBeVisible();
  const page = container.querySelector<HTMLElement>("[data-accounting-page]")!;
  const accountingContent = within(page);
  expect(page).toHaveClass("bg-odoo-bg", "text-odoo-text");
  expect(container.querySelector(".bg-odoo-dark")).not.toBeInTheDocument();
  const hasHardcodedLightText = [...container.querySelectorAll<HTMLElement>("[class]")].some(
    (element) => element.classList.contains("text-white/50"),
  );
  expect(hasHardcodedLightText).toBe(false);
  for (const cardTitle of [
    "Счета-фактуры для клиентов",
    "Счета поставщиков",
    "Банк",
    "Наличные",
    "Разные операции",
  ]) {
    expect(accountingContent.getByText(cardTitle)).toBeVisible();
  }
  expect(
    accountingContent.getByText("Счета-фактуры для клиентов").parentElement?.parentElement,
  ).toHaveClass("bg-odoo-surface", "border-odoo-border-light");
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
  const toolbarTitles = container.querySelectorAll(".nv-control-panel__title");
  expect(toolbarTitles).toHaveLength(1);
  expect(toolbarTitles[0]).toHaveTextContent("Бухгалтерия");
  expect(toolbarTitles[0]).toBeVisible();
  expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  expect(container.querySelectorAll(".nv-control-panel")).toHaveLength(1);
  expect(container.querySelector(".nv-control-panel--new-only")).toBeVisible();
  expect(container.querySelector("[data-accounting-page] h1")).not.toBeInTheDocument();

  const developmentDescription = screen.getByText(DEVELOPMENT_DESCRIPTION);
  expect(developmentDescription).toBeVisible();
  expect(developmentDescription.closest('[aria-hidden="true"]')).toBeNull();
});
