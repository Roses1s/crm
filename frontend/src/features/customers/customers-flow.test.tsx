/** Настоящий useCustomers и кеш с подменой только сети. */
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { clearTokens, setAccessToken } from "@/shared/api/auth";
import type { Customer, User } from "@/shared/types";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders } from "@/test/utils";

import { CustomersPage } from "./CustomersPage";

const MANAGER: User = {
  id: 17,
  email: "manager@example.test",
  first_name: "Анна",
  last_name: "Менеджер",
  role: "manager",
  is_active: true,
};
const ADMIN: User = {
  id: 99,
  email: "admin@example.test",
  first_name: "Иван",
  last_name: "Админ",
  role: "admin",
  is_active: true,
};
const STAMP = "2026-10-01T00:00:00Z";

let server: FakeServer | undefined;

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
});

function customer(id: number, overrides: Partial<Customer> = {}): Customer {
  return {
    id,
    name: `Клиент ${id}`,
    inn: "7701234567",
    assigned_to_id: 17,
    assigned_to_name: "Анна Менеджер",
    is_archived: false,
    can_open: true,
    loss_reason_name: null,
    logist_contact: "Открытый контакт",
    logist_phone: "+7 900 111-11-11",
    logist_email: "open@example.test",
    priority: 2,
    stage_name: "Переговоры",
    tags: [{ id: 1, name: "Крупный клиент", color: "#1e8449" }],
    updated_at: STAMP,
    ...overrides,
  };
}

function selectUi(user: User, view: "old" | "new", layout?: "tiles" | "table") {
  localStorage.setItem(`crm.ui.${user.id}.v1`, view);
  if (layout) localStorage.setItem(`crm.customers.layout.${user.id}.v1`, layout);
}

function LocationProbe() {
  const location = useLocation();
  const searchParams = new URLSearchParams(location.search);
  return (
    <output
      data-testid="current-url"
      data-search={searchParams.get("search") ?? ""}
      data-view={searchParams.get("view") ?? ""}
    >
      {location.pathname}
      {location.search}
    </output>
  );
}

describe("Страница клиентов с настоящим useCustomers", () => {
  it.each([
    { user: MANAGER, initialLayout: "tiles" as const },
    { user: ADMIN, initialLayout: "table" as const },
  ])(
    "соблюдает только can_open для $user.role в обеих раскладках",
    async ({ user, initialLayout }) => {
      const own = customer(1, { name: "Своя открытая компания" });
      const masked = customer(2, {
        name: "Чужая активная компания",
        assigned_to_id: 44,
        assigned_to_name: "Ирина Коллега",
        can_open: false,
        loss_reason_name: "СЕКРЕТНАЯ ПРИЧИНА",
        logist_contact: "СЕКРЕТНЫЙ КОНТАКТ",
        logist_phone: "+7 900 000-00-00",
        logist_email: "secret@example.test",
        priority: 3,
        stage_name: "СЕКРЕТНЫЙ ЭТАП",
        tags: [{ id: 91, name: "СЕКРЕТНЫЙ ТЕГ", color: "#1e8449" }],
      });
      const lost = customer(3, {
        name: "Чужая проигранная компания",
        assigned_to_id: 44,
        assigned_to_name: "Ирина Коллега",
        is_archived: true,
        can_open: true,
        loss_reason_name: "Отказ СБ",
      });
      const unassigned = customer(4, {
        name: "Неназначенная компания",
        assigned_to_id: null,
        assigned_to_name: null,
        can_open: false,
        logist_contact: null,
        logist_phone: null,
        logist_email: null,
        priority: null,
        stage_name: null,
        tags: [],
      });
      const rows = [own, masked, lost, unassigned];

      setAccessToken("тестовый-токен");
      selectUi(user, "new", initialLayout);
      server = startFakeApi([
        { path: "/auth/me", response: user },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60" },
          response: { count: rows.length, next: null, previous: null, results: rows },
        },
      ]);
      const userActions = userEvent.setup();
      const { container } = renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: "/customers" },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
      expect(await screen.findByText("Своя открытая компания")).toBeInTheDocument();
      expect(screen.getByRole("link", { name: /Своя открытая компания/ })).toHaveAttribute(
        "href",
        "/crm/leads/1",
      );
      expect(screen.getByRole("link", { name: /Чужая проигранная компания/ })).toHaveAttribute(
        "href",
        "/crm/leads/3",
      );
      expect(screen.getByText("Отказ СБ")).toBeInTheDocument();
      expect(screen.getByText("Не назначен")).toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /Чужая активная компания/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /Неназначенная компания/ }),
      ).not.toBeInTheDocument();
      expect(screen.getAllByLabelText("Доступ к карточке закрыт")).toHaveLength(2);

      if (initialLayout === "tiles") {
        expect(container.querySelector(".crm-customers-tiles--new")).toBeInTheDocument();
        await userActions.click(screen.getByRole("button", { name: "Таблица" }));
      } else {
        expect(screen.getByRole("region", { name: "Таблица клиентов" })).toBeInTheDocument();
        await userActions.click(screen.getByRole("button", { name: "Плитки" }));
      }

      expect(screen.getByRole("link", { name: /Своя открытая компания/ })).toHaveAttribute(
        "href",
        "/crm/leads/1",
      );
      expect(screen.getByRole("link", { name: /Чужая проигранная компания/ })).toHaveAttribute(
        "href",
        "/crm/leads/3",
      );
      expect(
        screen.queryByRole("link", { name: /Чужая активная компания/ }),
      ).not.toBeInTheDocument();
      expect(
        screen.queryByRole("link", { name: /Неназначенная компания/ }),
      ).not.toBeInTheDocument();
      expect(document.body.innerHTML).not.toContain("СЕКРЕТНАЯ");
      expect(document.body.innerHTML).not.toContain("СЕКРЕТНЫЙ");
      expect(document.body.innerHTML).not.toContain("secret@example.test");
      expect(document.body.innerHTML).not.toContain("+7 900 000-00-00");
      expect(screen.getByTestId("current-url")).toHaveTextContent("/customers");
      expect(localStorage.getItem(`crm.customers.layout.${user.id}.v1`)).toBe(
        initialLayout === "tiles" ? "table" : "tiles",
      );
      expect(
        server?.calls.filter(
          (call) => call.method === "GET" && call.url.includes("/crm/customers"),
        ),
      ).toHaveLength(1);
      expect(
        server?.calls.some(
          (call) => call.url.includes("/crm/leads/") || call.url.includes("by-inn"),
        ),
      ).toBe(false);
    },
  );

  it("по умолчанию оставляет старый вид и плитки, не показывая переключатель раскладки", async () => {
    setAccessToken("тестовый-токен");
    server = startFakeApi([
      { path: "/auth/me", response: MANAGER },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60" },
        response: {
          count: 1,
          next: null,
          previous: null,
          results: [customer(10, { name: "Старая плитка" })],
        },
      },
    ]);
    const { container } = renderWithProviders(<CustomersPage />, { route: "/customers" });

    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "old"));
    expect(await screen.findByRole("link", { name: /Старая плитка/ })).toHaveAttribute(
      "href",
      "/crm/leads/10",
    );
    expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Представление клиентов" })).not.toBeInTheDocument();
    expect(container.querySelector("[data-testid='customers-page-new']")).not.toBeInTheDocument();
    expect(readCurrentLayout(MANAGER.id)).toBeNull();
  });

  it("реально загружает страницу 2 из 61, сохраняет её при смене раскладки и не смешивает фильтры", async () => {
    const active = Array.from({ length: 61 }, (_, index) =>
      customer(index + 1, {
        name: `Проверочный клиент ${String(index + 1).padStart(3, "0")}`,
        inn: `770${String(index + 1).padStart(7, "0")}`,
        tags: [],
        priority: index % 4,
      }),
    );
    const lost = customer(900, {
      name: "Отдельный проигранный клиент",
      is_archived: true,
      can_open: true,
      loss_reason_name: "Отказ отдела закупок",
      tags: [],
    });
    const firstPage = {
      count: active.length,
      next: 2,
      previous: null,
      results: active.slice(0, 60),
    };
    const secondPage = {
      count: active.length,
      next: null,
      previous: 1,
      results: active.slice(60),
    };

    setAccessToken("тестовый-токен");
    selectUi(MANAGER, "new");
    server = startFakeApi([
      { path: "/auth/me", response: MANAGER },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: "Проверочный", archived: "false" },
        response: firstPage,
      },
      {
        path: "/crm/customers",
        query: { page: "2", page_size: "60", search: "Проверочный", archived: "false" },
        response: secondPage,
      },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: "Проверочный", archived: "true" },
        response: { count: 1, next: null, previous: null, results: [lost] },
      },
    ]);
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <CustomersPage />
        <LocationProbe />
      </>,
      { route: "/customers?search=Проверочный&view=active" },
    );

    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
    expect(await screen.findByText("Проверочный клиент 060")).toBeInTheDocument();
    expect(screen.queryByText("Проверочный клиент 061")).not.toBeInTheDocument();
    expect(screen.getByText("1-60 / 61")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Активные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("current-url")).toHaveTextContent("view=active");

    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 61" }));
    expect(await screen.findByText("Проверочный клиент 061")).toBeInTheDocument();
    expect(screen.getByText("1-61 / 61")).toBeInTheDocument();
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Таблица" }));
    expect(screen.getByRole("region", { name: "Таблица клиентов" })).toBeInTheDocument();
    expect(screen.getByText("Проверочный клиент 061")).toBeInTheDocument();
    expect(screen.getByText("1-61 / 61")).toBeInTheDocument();
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", "Проверочный");
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(2);

    await user.click(screen.getByRole("button", { name: "Проигранные" }));
    expect(await screen.findByText("Отдельный проигранный клиент")).toBeInTheDocument();
    expect(screen.getByText("Отказ отдела закупок")).toBeInTheDocument();
    expect(screen.queryByText("Проверочный клиент 061")).not.toBeInTheDocument();
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", "Проверочный");
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "lost");
    expect(screen.getByText("1-1 / 1")).toBeInTheDocument();
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(3);

    const customerRequests = server?.calls
      .filter((call) => call.method === "GET" && call.url.includes("/crm/customers"))
      .map((call) => new URL(call.url, "http://test.local").searchParams);
    expect(
      customerRequests?.map((query) => [
        query.get("page"),
        query.get("archived"),
        query.get("search"),
      ]),
    ).toEqual([
      ["1", "false", "Проверочный"],
      ["2", "false", "Проверочный"],
      ["1", "true", "Проверочный"],
    ]);
  });
});

function readCurrentLayout(userId: number): string | null {
  return localStorage.getItem(`crm.customers.layout.${userId}.v1`);
}
