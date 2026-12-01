/** Настоящий useCustomers и кеш с подменой только сети. */
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { createMemoryRouter, RouterProvider, useLocation, useNavigate } from "react-router-dom";
import { afterEach, describe, expect, it, vi } from "vitest";

import { clearTokens, setAccessToken } from "@/shared/api/auth";
import type { Customer, User } from "@/shared/types";
import { startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders, setTestUiView } from "@/test/utils";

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
  vi.useRealTimers();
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
  setTestUiView(view);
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

function CustomerRouteHarness() {
  const location = useLocation();
  const navigate = useNavigate();
  return (
    <>
      {location.pathname === "/customers" ? (
        <CustomersPage />
      ) : (
        <main data-testid="customer-detail-route">{location.pathname}</main>
      )}
      <LocationProbe />
      <button type="button" onClick={() => navigate(-1)}>
        Тест: назад
      </button>
      <button type="button" onClick={() => navigate(1)}>
        Тест: вперёд
      </button>
    </>
  );
}

function renderWithCustomerHistory(
  initialEntries: string[],
  initialIndex = initialEntries.length - 1,
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter([{ path: "*", element: <CustomerRouteHarness /> }], {
    initialEntries,
    initialIndex,
  });
  const view = render(
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>,
  );
  return { ...view, router, queryClient };
}

function jsonResponse(payload: unknown, status = 200): Response {
  return new Response(JSON.stringify(payload), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((resolvePromise) => {
    resolve = resolvePromise;
  });
  return { promise, resolve };
}

function customerPage(rows: Customer[], count = rows.length, next: number | null = null) {
  return { count, next, previous: null, results: rows };
}

function customerSequence(count: number, startId: number, prefix: string): Customer[] {
  return Array.from({ length: count }, (_, index) =>
    customer(startId + index, {
      name: `${prefix} ${String(index + 1).padStart(3, "0")}`,
      inn: `770${String(startId + index).padStart(7, "0")}`,
      tags: [],
    }),
  );
}

type View = "old" | "new";

async function chooseFilter(
  user: ReturnType<typeof userEvent.setup>,
  view: View,
  value: "all" | "active" | "lost",
) {
  const label = value === "all" ? "Все" : value === "active" ? "Активные" : "Проигранные";
  if (view === "old") {
    await user.selectOptions(screen.getByRole("combobox", { name: "Показывать клиентов" }), value);
    return;
  }
  await user.click(screen.getByRole("button", { name: label }));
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

  it.each([
    { user: MANAGER, view: "old" as const, layout: null },
    { user: MANAGER, view: "new" as const, layout: "tiles" as const },
    { user: MANAGER, view: "new" as const, layout: "table" as const },
    { user: ADMIN, view: "old" as const, layout: null },
    { user: ADMIN, view: "new" as const, layout: "tiles" as const },
    { user: ADMIN, view: "new" as const, layout: "table" as const },
  ])(
    "$user.role / $view / $layout: ссылки и закрытые поля определяет только can_open",
    async ({ user, view, layout }) => {
      const ownName = `${user.first_name} ${user.last_name}`;
      const otherOwner =
        user.id === MANAGER.id
          ? { id: 44, name: "Ирина Коллега" }
          : { id: MANAGER.id, name: "Анна Менеджер" };
      const ownActiveClosed = customer(101, {
        name: "Матрица доступа — своя активная закрытая",
        assigned_to_id: user.id,
        assigned_to_name: ownName,
        can_open: false,
        loss_reason_name: "СЕКРЕТНАЯ СВОЯ ПРИЧИНА",
        logist_contact: "СЕКРЕТНЫЙ СВОЙ КОНТАКТ",
        logist_phone: "+7 900 999-00-01",
        logist_email: "secret-own@example.test",
        priority: 3,
        stage_name: "СЕКРЕТНЫЙ СВОЙ ЭТАП",
        tags: [{ id: 91, name: "СЕКРЕТНЫЙ СВОЙ ТЕГ", color: "#e74c3c" }],
      });
      const foreignActiveOpen = customer(102, {
        name: "Матрица доступа — чужая активная открытая",
        assigned_to_id: otherOwner.id,
        assigned_to_name: otherOwner.name,
        can_open: true,
        logist_contact: "ОТКРЫТЫЙ ЧУЖОЙ КОНТАКТ",
        logist_phone: "+7 900 999-00-02",
        logist_email: "open-foreign@example.test",
        stage_name: "ОТКРЫТЫЙ ЧУЖОЙ ЭТАП",
        tags: [{ id: 92, name: "ОТКРЫТЫЙ ЧУЖОЙ ТЕГ", color: "#1e8449" }],
      });
      const ownLostOpen = customer(103, {
        name: "Матрица доступа — свой проигрыш открытый",
        assigned_to_id: user.id,
        assigned_to_name: ownName,
        is_archived: true,
        can_open: true,
        loss_reason_name: "ОТКРЫТАЯ СВОЯ ПРИЧИНА",
      });
      const foreignLostClosed = customer(104, {
        name: "Матрица доступа — чужой проигрыш закрытый",
        assigned_to_id: otherOwner.id,
        assigned_to_name: otherOwner.name,
        is_archived: true,
        can_open: false,
        loss_reason_name: "СЕКРЕТНАЯ ЧУЖАЯ ПРИЧИНА",
        logist_contact: "СЕКРЕТНЫЙ ЧУЖОЙ КОНТАКТ",
        logist_phone: "+7 900 999-00-04",
        logist_email: "secret-foreign@example.test",
        priority: 2,
        stage_name: "СЕКРЕТНЫЙ ЧУЖОЙ ЭТАП",
        tags: [{ id: 94, name: "СЕКРЕТНЫЙ ЧУЖОЙ ТЕГ", color: "#e74c3c" }],
      });
      const unassignedClosed = customer(105, {
        name: "Матрица доступа — неназначенный закрытый",
        assigned_to_id: null,
        assigned_to_name: null,
        can_open: false,
        logist_contact: "СЕКРЕТНЫЙ КОНТАКТ БЕЗ НАЗНАЧЕНИЯ",
        logist_phone: "+7 900 999-00-05",
        logist_email: "secret-unassigned@example.test",
        priority: 1,
        stage_name: "СЕКРЕТНЫЙ ЭТАП БЕЗ НАЗНАЧЕНИЯ",
        tags: [{ id: 95, name: "СЕКРЕТНЫЙ ТЕГ БЕЗ НАЗНАЧЕНИЯ", color: "#e74c3c" }],
      });
      const unassignedOpen = customer(106, {
        name: "Матрица доступа — неназначенный открытый",
        assigned_to_id: null,
        assigned_to_name: null,
        can_open: true,
        logist_contact: "ОТКРЫТЫЙ КОНТАКТ БЕЗ НАЗНАЧЕНИЯ",
        logist_phone: "+7 900 999-00-06",
        logist_email: "open-unassigned@example.test",
        priority: 3,
        stage_name: "ОТКРЫТЫЙ ЭТАП БЕЗ НАЗНАЧЕНИЯ",
        tags: [{ id: 96, name: "ОТКРЫТЫЙ ТЕГ БЕЗ НАЗНАЧЕНИЯ", color: "#1e8449" }],
      });
      const rows = [
        ownActiveClosed,
        foreignActiveOpen,
        ownLostOpen,
        foreignLostClosed,
        unassignedClosed,
        unassignedOpen,
      ];
      const closedValues = [
        "СЕКРЕТНАЯ СВОЯ ПРИЧИНА",
        "СЕКРЕТНЫЙ СВОЙ КОНТАКТ",
        "+7 900 999-00-01",
        "secret-own@example.test",
        "СЕКРЕТНЫЙ СВОЙ ЭТАП",
        "СЕКРЕТНЫЙ СВОЙ ТЕГ",
        "СЕКРЕТНАЯ ЧУЖАЯ ПРИЧИНА",
        "СЕКРЕТНЫЙ ЧУЖОЙ КОНТАКТ",
        "+7 900 999-00-04",
        "secret-foreign@example.test",
        "СЕКРЕТНЫЙ ЧУЖОЙ ЭТАП",
        "СЕКРЕТНЫЙ ЧУЖОЙ ТЕГ",
        "СЕКРЕТНЫЙ КОНТАКТ БЕЗ НАЗНАЧЕНИЯ",
        "+7 900 999-00-05",
        "secret-unassigned@example.test",
        "СЕКРЕТНЫЙ ЭТАП БЕЗ НАЗНАЧЕНИЯ",
        "СЕКРЕТНЫЙ ТЕГ БЕЗ НАЗНАЧЕНИЯ",
      ];

      setAccessToken("тестовый-токен");
      selectUi(user, view, layout ?? undefined);
      server = startFakeApi([
        { path: "/auth/me", response: user },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search: "Матрица доступа" },
          response: customerPage(rows),
        },
      ]);
      const { container } = renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: "/customers?search=Матрица%20доступа" },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
      expect(await screen.findByText(ownActiveClosed.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(foreignActiveOpen.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(ownLostOpen.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(foreignLostClosed.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(unassignedClosed.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(unassignedOpen.name, { exact: true })).toBeInTheDocument();
      expect(screen.getAllByText("Не назначен", { exact: true })).toHaveLength(2);

      for (const row of [foreignActiveOpen, ownLostOpen, unassignedOpen]) {
        expect(screen.getByRole("link", { name: new RegExp(row.name) })).toHaveAttribute(
          "href",
          `/crm/leads/${row.id}`,
        );
      }
      for (const row of [ownActiveClosed, foreignLostClosed, unassignedClosed]) {
        expect(screen.queryByRole("link", { name: row.name })).not.toBeInTheDocument();
      }
      expect(screen.getByText("ОТКРЫТЫЙ ЧУЖОЙ ТЕГ", { exact: true })).toBeInTheDocument();
      expect(screen.getByText("ОТКРЫТЫЙ ТЕГ БЕЗ НАЗНАЧЕНИЯ", { exact: true })).toBeInTheDocument();
      expect(screen.getByText("ОТКРЫТАЯ СВОЯ ПРИЧИНА", { exact: true })).toBeInTheDocument();
      if (view === "new") {
        expect(screen.getByText("ОТКРЫТЫЙ ЧУЖОЙ ЭТАП", { exact: true })).toBeInTheDocument();
        expect(
          screen.getByText("ОТКРЫТЫЙ ЭТАП БЕЗ НАЗНАЧЕНИЯ", { exact: true }),
        ).toBeInTheDocument();
        expect(screen.getByRole("group", { name: "Представление клиентов" })).toBeInTheDocument();
        expect(
          screen.getByRole("button", { name: layout === "tiles" ? "Плитки" : "Таблица" }),
        ).toHaveAttribute("aria-pressed", "true");
        expect(readCurrentLayout(user.id)).toBe(layout);
        if (layout === "table") {
          expect(screen.getByRole("region", { name: "Таблица клиентов" })).toBeInTheDocument();
        } else {
          expect(container.querySelector(".crm-customers-tiles--new")).toBeInTheDocument();
        }
        expect(screen.getAllByLabelText("Доступ к карточке закрыт")).toHaveLength(3);
      } else {
        expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toBeInTheDocument();
        expect(
          screen.queryByRole("group", { name: "Представление клиентов" }),
        ).not.toBeInTheDocument();
        expect(screen.getAllByLabelText("Доступна только базовая информация")).toHaveLength(3);
        expect(readCurrentLayout(user.id)).toBeNull();
      }

      const serializedAttributes = Array.from(container.querySelectorAll("*"))
        .flatMap((element) =>
          Array.from(element.attributes, ({ name, value }) => `${name}=${value}`),
        )
        .join("\\n");
      for (const secret of closedValues) {
        expect(container.innerHTML).not.toContain(secret);
        expect(serializedAttributes).not.toContain(secret);
      }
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

  it("по умолчанию включает новый вид и плитки", async () => {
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

    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
    expect(await screen.findByRole("link", { name: /Старая плитка/ })).toHaveAttribute(
      "href",
      "/crm/leads/10",
    );
    expect(screen.getByRole("group", { name: "Представление клиентов" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Плитки" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Таблица" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
    expect(screen.queryByRole("combobox", { name: "Показывать клиентов" })).not.toBeInTheDocument();
    expect(container.querySelector("[data-testid='customers-page-new']")).toBeInTheDocument();
    expect(readCurrentLayout(MANAGER.id)).toBeNull();
  });

  it.each([
    { user: MANAGER, view: "old" as const, layout: null },
    { user: MANAGER, view: "new" as const, layout: "tiles" as const },
    { user: MANAGER, view: "new" as const, layout: "table" as const },
    { user: ADMIN, view: "old" as const, layout: null },
    { user: ADMIN, view: "new" as const, layout: "tiles" as const },
    { user: ADMIN, view: "new" as const, layout: "table" as const },
  ])(
    "$user.role / $view / $layout сохраняет поиск и передаёт фильтр в архив сервера",
    async ({ user, view, layout }) => {
      const active = customer(201, { name: "Отбор — активный результат" });
      const lost = customer(202, {
        name: "Отбор — проигранный результат",
        is_archived: true,
        loss_reason_name: "Серверная причина",
      });
      const rows = [active, lost];
      const search = "Отбор клиентов";

      setAccessToken("тестовый-токен");
      selectUi(user, view, layout ?? undefined);
      server = startFakeApi([
        { path: "/auth/me", response: user },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search, archived: "false" },
          response: customerPage([active], 1),
        },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search, archived: "true" },
          response: customerPage([lost], 1),
        },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search },
          response: customerPage(rows),
        },
      ]);
      const userActions = userEvent.setup();
      renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: `/customers?search=${encodeURIComponent(search)}&view=active` },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
      expect(await screen.findByText(active.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");
      if (view === "old") {
        expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toHaveValue("active");
      } else {
        expect(screen.getByRole("button", { name: "Активные" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      }

      await chooseFilter(userActions, view, "lost");
      expect(await screen.findByText(lost.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText("Серверная причина", { exact: true })).toBeInTheDocument();
      expect(screen.queryByText(active.name, { exact: true })).not.toBeInTheDocument();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "lost");
      if (view === "old") {
        expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toHaveValue("lost");
      } else {
        expect(screen.getByRole("button", { name: "Проигранные" })).toHaveAttribute(
          "aria-pressed",
          "true",
        );
      }

      await chooseFilter(userActions, view, "all");
      expect(await screen.findByText(active.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText(lost.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "");
      if (view === "old") {
        expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toHaveValue("all");
      } else {
        expect(screen.getByRole("button", { name: "Все" })).toHaveAttribute("aria-pressed", "true");
      }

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
        ["1", "false", search],
        ["1", "true", search],
        ["1", null, search],
      ]);
    },
  );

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

  it.each([{ layout: "tiles" as const }, { layout: "table" as const }])(
    "$layout: задерживает первую страницу, показывает загрузку и блокирует следующую до ответа",
    async ({ layout }) => {
      const firstResponse = deferred<Response>();
      const secondResponse = deferred<Response>();
      const firstRows = customerSequence(60, 300, "Загруженный клиент");
      const lastRow = customer(360, { name: "Загруженный клиент 061" });
      const search = "Загружаемый набор";

      setAccessToken("тестовый-токен");
      selectUi(MANAGER, "new", layout);
      server = startFakeApi([
        { path: "/auth/me", response: MANAGER },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search, archived: "false" },
          response: () => firstResponse.promise,
        },
        {
          path: "/crm/customers",
          query: { page: "2", page_size: "60", search, archived: "false" },
          response: () => secondResponse.promise,
        },
      ]);
      const user = userEvent.setup();
      const { container } = renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: `/customers?search=${encodeURIComponent(search)}&view=active` },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
      await waitFor(() =>
        expect(
          server?.calls.filter(
            (call) => call.method === "GET" && call.url.includes("/crm/customers"),
          ),
        ).toHaveLength(1),
      );
      const loadingStatus = container.querySelector<HTMLElement>(
        ".crm-customers-loading [role='status']",
      )!;
      expect(loadingStatus).toHaveTextContent("Загрузка клиентов…");
      expect(loadingStatus).toBeVisible();
      expect(
        container.querySelector(
          layout === "tiles" ? ".crm-customers-tile-skeleton" : ".crm-customers-table-skeleton",
        ),
      ).toBeInTheDocument();

      await act(async () => {
        firstResponse.resolve(jsonResponse(customerPage(firstRows, 61, 2)));
        await firstResponse.promise;
      });
      expect(
        await screen.findByText("Загруженный клиент 060", { exact: true }),
      ).toBeInTheDocument();
      expect(screen.getByText("1-60 / 61")).toBeInTheDocument();
      expect(screen.queryByText(lastRow.name, { exact: true })).not.toBeInTheDocument();

      const showMore = screen.getByRole("button", { name: "Показать ещё 1 из 61" });
      await user.click(showMore);
      await waitFor(() => expect(showMore).toBeDisabled());
      expect(showMore).toHaveTextContent("Загрузка…");
      expect(screen.getByText("Загруженный клиент 001", { exact: true })).toBeInTheDocument();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");

      await act(async () => {
        secondResponse.resolve(jsonResponse(customerPage([lastRow], 61)));
        await secondResponse.promise;
      });
      expect(await screen.findByText(lastRow.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText("1-61 / 61")).toBeInTheDocument();
      expect(
        server?.calls.filter(
          (call) => call.method === "GET" && call.url.includes("/crm/customers"),
        ),
      ).toHaveLength(2);
    },
  );

  it.each([{ layout: "tiles" as const }, { layout: "table" as const }])(
    "$layout: ошибка первой страницы исчезает после успешного повтора",
    async ({ layout }) => {
      let attempts = 0;
      const loaded = customer(401, { name: "Клиент после повтора первой страницы" });
      const search = "Ошибка первого ответа";

      setAccessToken("тестовый-токен");
      selectUi(ADMIN, "new", layout);
      server = startFakeApi([
        { path: "/auth/me", response: ADMIN },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search, archived: "false" },
          response: () => {
            attempts += 1;
            return attempts === 1
              ? jsonResponse({ detail: "Временная ошибка" }, 503)
              : jsonResponse(customerPage([loaded]));
          },
        },
      ]);
      const user = userEvent.setup();
      renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: `/customers?search=${encodeURIComponent(search)}&view=active` },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
      expect(await screen.findByText("Не удалось загрузить клиентов.")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Повторить" })).toBeEnabled();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");

      await user.click(screen.getByRole("button", { name: "Повторить" }));
      expect(await screen.findByText(loaded.name, { exact: true })).toBeInTheDocument();
      expect(screen.queryByText("Не удалось загрузить клиентов.")).not.toBeInTheDocument();
      expect(screen.getByText("1-1 / 1")).toBeInTheDocument();
      expect(attempts).toBe(2);
      expect(
        server?.calls.filter(
          (call) => call.method === "GET" && call.url.includes("/crm/customers"),
        ),
      ).toHaveLength(2);
    },
  );

  it.each([{ layout: "tiles" as const }, { layout: "table" as const }])(
    "$layout: ошибка следующей страницы повторяется без потери клиентов и серверного итога",
    async ({ layout }) => {
      let nextAttempts = 0;
      const firstRows = customerSequence(60, 500, "Сохранённый клиент");
      const lastRow = customer(560, { name: "Клиент после повтора следующей страницы" });
      const search = "Проверка повтора страницы";

      setAccessToken("тестовый-токен");
      selectUi(MANAGER, "new", layout);
      server = startFakeApi([
        { path: "/auth/me", response: MANAGER },
        {
          path: "/crm/customers",
          query: { page: "1", page_size: "60", search, archived: "false" },
          response: customerPage(firstRows, 61, 2),
        },
        {
          path: "/crm/customers",
          query: { page: "2", page_size: "60", search, archived: "false" },
          response: () => {
            nextAttempts += 1;
            return nextAttempts === 1
              ? jsonResponse({ detail: "Временная ошибка страницы 2" }, 503)
              : jsonResponse(customerPage([lastRow], 61));
          },
        },
      ]);
      const user = userEvent.setup();
      renderWithProviders(
        <>
          <CustomersPage />
          <LocationProbe />
        </>,
        { route: `/customers?search=${encodeURIComponent(search)}&view=active` },
      );

      await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
      expect(
        await screen.findByText("Сохранённый клиент 060", { exact: true }),
      ).toBeInTheDocument();
      expect(screen.getByText("1-60 / 61")).toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 61" }));
      expect(
        await screen.findByText("Не удалось загрузить следующую страницу клиентов."),
      ).toBeInTheDocument();
      expect(screen.getByText("Сохранённый клиент 001", { exact: true })).toBeInTheDocument();
      expect(screen.getByText("Сохранённый клиент 060", { exact: true })).toBeInTheDocument();
      expect(screen.queryByText(lastRow.name, { exact: true })).not.toBeInTheDocument();
      expect(screen.getByText("1-60 / 61")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Активные" })).toHaveAttribute(
        "aria-pressed",
        "true",
      );
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");

      await user.click(screen.getByRole("button", { name: "Повторить" }));
      expect(await screen.findByText(lastRow.name, { exact: true })).toBeInTheDocument();
      expect(screen.getByText("Сохранённый клиент 001", { exact: true })).toBeInTheDocument();
      expect(screen.getByText("1-61 / 61")).toBeInTheDocument();
      expect(
        screen.queryByText("Не удалось загрузить следующую страницу клиентов."),
      ).not.toBeInTheDocument();
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
      expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");
      expect(nextAttempts).toBe(2);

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
        ["1", "false", search],
        ["2", "false", search],
        ["2", "false", search],
      ]);
    },
  );

  it("ищет по ИНН и отправляет запрос ровно после debounce в 300 мс", async () => {
    const inn = "7812345678";
    const initial = customer(701, { name: "Исходный клиент", inn: "7700000001" });
    const matched = customer(702, { name: "Найдено по ИНН", inn });
    let secondRequestAt = 0;

    setAccessToken("тестовый-токен");
    selectUi(ADMIN, "new", "tiles");
    server = startFakeApi([
      { path: "/auth/me", response: ADMIN },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: inn, archived: "false" },
        response: () => {
          secondRequestAt = Date.now();
          return customerPage([matched]);
        },
      },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", archived: "false" },
        response: customerPage([initial]),
      },
    ]);
    renderWithProviders(
      <>
        <CustomersPage />
        <LocationProbe />
      </>,
      { route: "/customers?view=active" },
    );

    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
    expect(await screen.findByText(initial.name, { exact: true })).toBeInTheDocument();
    const search = screen.getByRole("textbox", { name: "Поиск" });

    const searchStartedAt = Date.now();
    fireEvent.change(search, { target: { value: inn } });
    expect(search).toHaveValue(inn);
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(1);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", "");

    await waitFor(() =>
      expect(
        server?.calls.filter(
          (call) => call.method === "GET" && call.url.includes("/crm/customers"),
        ),
      ).toHaveLength(2),
    );
    expect(secondRequestAt - searchStartedAt).toBeGreaterThanOrEqual(300);
    expect(await screen.findByText(matched.name, { exact: true })).toBeInTheDocument();
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", inn);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(2);
    const searchRequest = new URL(
      server!.calls.filter((call) => call.url.includes("/crm/customers"))[1]!.url,
      "http://test.local",
    );
    expect(searchRequest.searchParams.get("search")).toBe(inn);
    expect(searchRequest.searchParams.get("archived")).toBe("false");
    expect(server?.calls.some((call) => call.url.includes("by-inn"))).toBe(false);
  });

  it("Back/Forward синхронизируют поиск, фильтр, URL и серверные параметры", async () => {
    const activeSearch = "7701111001";
    const lostSearch = "7802222002";
    const active = customer(711, { name: "Активный после Back", inn: activeSearch });
    const lost = customer(712, {
      name: "Проигранный после Forward",
      inn: lostSearch,
      is_archived: true,
      loss_reason_name: "Причина перехода по истории",
    });

    setAccessToken("тестовый-токен");
    selectUi(ADMIN, "new", "table");
    server = startFakeApi([
      { path: "/auth/me", response: ADMIN },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: lostSearch, archived: "true" },
        response: customerPage([lost]),
      },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: activeSearch, archived: "false" },
        response: customerPage([active]),
      },
    ]);
    const user = userEvent.setup();
    renderWithCustomerHistory([
      `/customers?search=${activeSearch}&view=active`,
      `/customers?search=${lostSearch}&view=lost`,
    ]);

    expect(await screen.findByText(lost.name, { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue(lostSearch);
    expect(screen.getByRole("button", { name: "Проигранные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", lostSearch);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "lost");

    await user.click(screen.getByRole("button", { name: "Тест: назад" }));
    expect(await screen.findByText(active.name, { exact: true })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue(activeSearch),
    );
    expect(screen.getByRole("button", { name: "Активные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", activeSearch);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");

    await user.click(screen.getByRole("button", { name: "Тест: вперёд" }));
    expect(await screen.findByText(lost.name, { exact: true })).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue(lostSearch),
    );
    expect(screen.getByRole("button", { name: "Проигранные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", lostSearch);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "lost");

    const customerRequests = server?.calls
      .filter((call) => call.method === "GET" && call.url.includes("/crm/customers"))
      .map((call) => new URL(call.url, "http://test.local").searchParams);
    expect(
      customerRequests?.some(
        (query) => query.get("search") === activeSearch && query.get("archived") === "false",
      ),
    ).toBe(true);
    expect(
      customerRequests?.every((query) =>
        [activeSearch, lostSearch].includes(query.get("search") ?? ""),
      ),
    ).toBe(true);
  });

  it("перезагрузка восстанавливает раскладку, поиск и фильтр из localStorage и URL", async () => {
    const search = "reloadable-customers";
    const lost = customer(721, {
      name: "Клиент после перезагрузки",
      is_archived: true,
      loss_reason_name: "Сохраняемый фильтр",
    });
    const route = `/customers?search=${search}&view=lost`;

    setAccessToken("тестовый-токен");
    selectUi(ADMIN, "new", "table");
    server = startFakeApi([
      { path: "/auth/me", response: ADMIN },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search, archived: "true" },
        response: customerPage([lost], 7),
      },
    ]);

    const firstPage = renderWithCustomerHistory([route]);
    expect(await screen.findByText(lost.name, { exact: true })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Таблица" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Проигранные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    firstPage.unmount();

    renderWithCustomerHistory([route]);
    expect(await screen.findByText(lost.name, { exact: true })).toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(screen.getByRole("button", { name: "Таблица" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Таблица клиентов" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Проигранные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue(search);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", search);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "lost");
    expect(readCurrentLayout(ADMIN.id)).toBe("table");
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(2);
  });

  it("переход в карточку до конца debounce не дописывает старые параметры списка", async () => {
    const initialSearch = "Исходный список";
    const initial = customer(731, { name: "Карточка без лишних query-параметров" });

    setAccessToken("тестовый-токен");
    selectUi(MANAGER, "new", "tiles");
    server = startFakeApi([
      { path: "/auth/me", response: MANAGER },
      {
        path: "/crm/customers",
        query: { page: "1", page_size: "60", search: initialSearch, archived: "false" },
        response: customerPage([initial]),
      },
    ]);
    const { router } = renderWithCustomerHistory([
      `/customers?search=${encodeURIComponent(initialSearch)}&view=active`,
    ]);

    expect(await screen.findByRole("link", { name: new RegExp(initial.name) })).toHaveAttribute(
      "href",
      `/crm/leads/${initial.id}`,
    );
    const search = screen.getByRole("textbox", { name: "Поиск" });

    vi.useFakeTimers();
    fireEvent.change(search, { target: { value: "Черновой ввод" } });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(299);
    });
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", initialSearch);
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(1);

    await act(async () => {
      fireEvent.click(screen.getByRole("link", { name: new RegExp(initial.name) }));
    });
    expect(screen.getByTestId("customer-detail-route")).toHaveTextContent(
      `/crm/leads/${initial.id}`,
    );
    expect(screen.getByTestId("current-url")).toHaveTextContent(`/crm/leads/${initial.id}`);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", "");
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "");

    await act(async () => {
      await vi.advanceTimersByTimeAsync(1);
    });
    expect(router.state.location.pathname).toBe(`/crm/leads/${initial.id}`);
    expect(router.state.location.search).toBe("");
    expect(
      server?.calls.filter((call) => call.method === "GET" && call.url.includes("/crm/customers")),
    ).toHaveLength(1);

    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Тест: назад" }));
    });
    expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue(initialSearch);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-search", initialSearch);
    expect(screen.getByTestId("current-url")).toHaveAttribute("data-view", "active");
    expect(server?.calls.some((call) => call.url.includes("Черновой"))).toBe(false);
  });
});

function readCurrentLayout(userId: number): string | null {
  return localStorage.getItem(`crm.customers.layout.${userId}.v1`);
}
