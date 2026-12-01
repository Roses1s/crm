import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it } from "vitest";

import { AccountingPage } from "./AccountingPage";
import { clearTokens, setAccessToken } from "@/shared/api/auth";
import { toggleTheme } from "@/shared/lib/theme";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders } from "@/test/utils";

type UiView = "old" | "new";
type Theme = "light" | "dark";

let server: FakeServer | undefined;
const DEVELOPMENT_DESCRIPTION =
  "Раздел в разработке — скоро здесь появятся счета, банк и кассовые операции";
const NEW_DESCRIPTION =
  "Бухгалтерские данные и операции пока не подключены. Ниже — только статичные названия блоков и краткие пояснения.";
const PREVIEW_TITLES = [
  "Счета клиентам",
  "Счета поставщикам",
  "Банк",
  "Наличные",
  "Разные операции",
] as const;
const PREVIEW_CAPTIONS = [
  "Выставление и оплата",
  "Перевозчики и подрядчики",
  "Выписки и сверка",
  "Касса",
  "Корректировки",
] as const;
const LEGACY_PREVIEW_TITLES = [
  "Счета-фактуры для клиентов",
  "Счета поставщиков",
  "Банк",
  "Наличные",
  "Разные операции",
] as const;

async function openAccountingPage(view: UiView, theme: Theme) {
  const user = userEvent.setup();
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

  const rendered = renderWithProviders(<AccountingPage />, { route: "/accounting" });
  const profileButton = await screen.findByRole("button", { name: "Меню профиля" });
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "old"));

  if (view === "new") {
    await user.click(profileButton);
    const viewSwitch = screen.getByRole("switch", { name: "Новый вид" });
    expect(viewSwitch).toHaveAttribute("aria-checked", "false");
    await user.click(viewSwitch);
    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
    expect(localStorage.getItem("crm.ui.1.v1")).toBe("new");
  }

  const currentProfileButton = screen.getByRole("button", { name: "Меню профиля" });
  if (screen.queryByRole("menu")) await user.click(currentProfileButton);

  await user.click(currentProfileButton);
  const themeSwitch = screen.getByRole("switch", { name: "Тёмный режим" });
  const expectedDark = theme === "dark" ? "true" : "false";
  if ((await themeSwitch.getAttribute("aria-checked")) !== expectedDark) {
    await user.click(themeSwitch);
  }
  await waitFor(() => expect(themeSwitch).toHaveAttribute("aria-checked", expectedDark));
  if (localStorage.getItem("crm-theme") !== theme) {
    await user.click(themeSwitch);
    await waitFor(() =>
      expect(themeSwitch).toHaveAttribute("aria-checked", String(theme !== "dark")),
    );
    await user.click(themeSwitch);
    await waitFor(() => expect(themeSwitch).toHaveAttribute("aria-checked", expectedDark));
  }
  if (theme === "dark") {
    expect(document.documentElement).toHaveClass("dark");
    expect(localStorage.getItem("crm-theme")).toBe("dark");
  } else {
    expect(document.documentElement).not.toHaveClass("dark");
    expect(localStorage.getItem("crm-theme")).toBe("light");
  }
  expect(document.documentElement).toHaveAttribute("data-ui", view);
  if (view === "new") expect(localStorage.getItem("crm.ui.1.v1")).toBe("new");
  else expect(localStorage.getItem("crm.ui.1.v1")).toBeNull();

  await user.click(screen.getByRole("button", { name: "Меню профиля" }));
  await waitFor(() => expect(screen.queryByRole("menu")).not.toBeInTheDocument());

  return rendered;
}

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  if (document.documentElement.classList.contains("dark")) act(() => toggleTheme());
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
});

it.each([
  { view: "old" as const, theme: "light" as const },
  { view: "old" as const, theme: "dark" as const },
  { view: "new" as const, theme: "light" as const },
  { view: "new" as const, theme: "dark" as const },
])("показывает заглушку в режиме $view и теме $theme", async ({ view, theme }) => {
  const { container } = await openAccountingPage(view, theme);
  const page = container.querySelector<HTMLElement>("[data-accounting-page]");
  expect(page).not.toBeNull();
  expect(document.documentElement).toHaveAttribute("data-ui", view);
  expect(container.querySelector(".crm-app-shell")).toHaveAttribute(
    "data-shell-mode",
    view === "new" ? "new" : "legacy",
  );
  expect(container.querySelectorAll(".nv-control-panel__title")).toHaveLength(1);
  expect(container.querySelector(".nv-control-panel__title")).toHaveTextContent("Бухгалтерия");
  expect(container.querySelectorAll(".nv-control-panel")).toHaveLength(1);

  if (view === "old") {
    const legacyHeading = await screen.findByRole("heading", { name: "Бухгалтерия" });
    expect(legacyHeading).toBeVisible();
    const legacyDescription = screen.getByText(DEVELOPMENT_DESCRIPTION);
    expect(legacyDescription).toBeVisible();
    expect(legacyDescription.closest('[aria-hidden="true"]')).toBeNull();
    expect(container.querySelector(".nv-control-panel--new-only")).not.toBeVisible();
    expect(page).toHaveClass("bg-odoo-bg", "text-odoo-text");
    expect(container.querySelector(".bg-odoo-dark")).not.toBeInTheDocument();

    const hasHardcodedLightText = [...container.querySelectorAll<HTMLElement>("[class]")].some(
      (element) => element.classList.contains("text-white/50"),
    );
    expect(hasHardcodedLightText).toBe(false);

    const legacyContent = within(page!);
    for (const title of LEGACY_PREVIEW_TITLES) {
      expect(legacyContent.getByText(title)).toBeVisible();
    }
    expect(legacyContent.queryByText("Счета клиентам")).not.toBeInTheDocument();
    expect(
      legacyContent.getByText("Счета-фактуры для клиентов").parentElement?.parentElement,
    ).toHaveClass("bg-odoo-surface", "border-odoo-border-light");
  } else {
    expect(container.querySelector(".nv-control-panel--new-only")).toBeVisible();
    expect(container.querySelector("[data-accounting-page] h1")).toHaveTextContent(
      "Раздел в разработке",
    );
    expect(container.querySelector("[data-accounting-page] h1")).not.toHaveTextContent(
      "Бухгалтерия",
    );
    expect(screen.queryByRole("heading", { name: "Бухгалтерия" })).not.toBeInTheDocument();

    const information = screen.getByText(NEW_DESCRIPTION);
    expect(information).toBeVisible();
    expect(information.closest('[aria-hidden="true"]')).toBeNull();

    const commonCard = container.querySelector(".accounting-new-view__card");
    expect(container.querySelectorAll(".accounting-new-view__card")).toHaveLength(1);
    expect(commonCard).toContainElement(information);

    const previewSection = screen.getByRole("region", {
      name: "Предварительный обзор разделов бухгалтерии",
    });
    expect(commonCard).toContainElement(previewSection);
    const previews = within(previewSection).getAllByRole("article");
    expect(previews).toHaveLength(5);
    expect(container.querySelectorAll("[data-accounting-preview]")).toHaveLength(5);
    for (const [index, title] of PREVIEW_TITLES.entries()) {
      const article = previews[index];
      const heading = within(article).getByRole("heading", { level: 2, name: title });
      const caption = within(article).getByText(PREVIEW_CAPTIONS[index]);
      expect(heading).toBeVisible();
      expect(heading.closest("[aria-hidden='true']")).toBeNull();
      expect(caption).toBeVisible();
      expect(caption.closest("[aria-hidden='true']")).toBeNull();
    }
    expect(
      previewSection.querySelectorAll("a, button, input, select, textarea, [tabindex]").length,
    ).toBe(0);
    expect(
      page!.querySelectorAll("a, button, input, select, textarea, [role='button']"),
    ).toHaveLength(0);
    expect(previewSection.querySelector("[aria-hidden='true']")).not.toBeNull();
    expect(page).not.toHaveTextContent(/\b\d[\d,.]*\s?(?:₽|руб(?:\.|лей)?)/i);
  }

  const accountingRequests = server!.calls.filter((call) =>
    /(?:accounting|invoice|bank|cash|billing)/i.test(
      new URL(call.url, "http://test.local").pathname,
    ),
  );
  expect(accountingRequests).toEqual([]);
  expect(
    server!.calls.every((call) =>
      new URL(call.url, "http://test.local").pathname.endsWith("/auth/me"),
    ),
  ).toBe(true);
});
