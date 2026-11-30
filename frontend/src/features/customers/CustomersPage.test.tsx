import { fireEvent, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { CustomersPage } from "@/features/customers/CustomersPage";
import type { Customer } from "@/shared/types";
import { renderWithProviders } from "@/test/utils";

const { useCustomersMock } = vi.hoisted(() => ({ useCustomersMock: vi.fn() }));

vi.mock("@/shared/api/hooks", () => ({
  useCustomers: useCustomersMock,
  useMe: () => ({
    data: {
      id: 1,
      email: "manager@example.com",
      first_name: "Мария",
      last_name: "Петрова",
      role: "manager",
      is_active: true,
    },
  }),
}));
vi.mock("@/app/layout/Navbar", () => ({ Navbar: () => null }));

afterEach(() => {
  useCustomersMock.mockReset();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
});

function customer(id: number, overrides: Partial<Customer> = {}): Customer {
  return {
    id,
    name: `Клиент ${id}`,
    inn: "7701234567",
    assigned_to_id: 1,
    assigned_to_name: "Мария Петрова",
    is_archived: false,
    can_open: true,
    loss_reason_name: null,
    logist_contact: "",
    logist_phone: "",
    logist_email: null,
    priority: 0,
    stage_name: "Новый",
    tags: [],
    updated_at: "2026-10-01T10:00:00Z",
    ...overrides,
  };
}

describe("Страница клиентов", () => {
  it("не добавляет действие создания клиента в новом каркасе", () => {
    localStorage.setItem("crm.ui.1.v1", "new");
    useCustomersMock.mockReturnValue({
      data: { items: [], total: 0, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    const { container } = renderWithProviders(<CustomersPage />, { route: "/customers" });

    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(screen.queryByRole("button", { name: "Новый" })).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "Новый" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Плитки" })).toHaveAttribute("aria-pressed", "true");
  });

  it("оставляет старый вид и плиточную разметку по умолчанию без переключателя", () => {
    useCustomersMock.mockReturnValue({
      data: { items: [customer(1, { name: "ООО Север" })], total: 1, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    const { container } = renderWithProviders(<CustomersPage />);

    expect(document.documentElement).toHaveAttribute("data-ui", "old");
    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");
    expect(screen.getByRole("link", { name: /ООО Север/ })).toHaveAttribute("href", "/crm/leads/1");
    expect(screen.queryByRole("group", { name: "Представление клиентов" })).not.toBeInTheDocument();
    expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toBeInTheDocument();
  });

  it("в новом виде меняет только раскладку, сохраняя отбор и предпочтение пользователя", async () => {
    localStorage.setItem("crm.ui.1.v1", "new");
    const open = customer(1, { name: "ООО Север" });
    const masked = customer(2, {
      name: "ООО Юг",
      can_open: false,
      logist_contact: null,
      logist_phone: null,
      logist_email: null,
      priority: null,
      stage_name: null,
    });
    useCustomersMock.mockReturnValue({
      data: { items: [open, masked], total: 2, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    const user = userEvent.setup();

    renderWithProviders(<CustomersPage />, { route: "/customers?search=Север&view=active" });

    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(screen.getByRole("button", { name: "Плитки" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Активные" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(screen.queryByRole("combobox", { name: "Показывать клиентов" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Таблица" }));

    expect(localStorage.getItem("crm.customers.layout.1.v1")).toBe("table");
    expect(screen.getByRole("button", { name: "Таблица" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("region", { name: "Таблица клиентов" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ООО Север" })).toHaveAttribute("href", "/crm/leads/1");
    expect(screen.queryByRole("link", { name: "ООО Юг" })).not.toBeInTheDocument();
    expect(useCustomersMock).toHaveBeenLastCalledWith("Север", false);
  });

  it("показывает найденных клиентов, поиск и ограничивает доступ к чужой карточке", () => {
    const open = customer(1, { name: "ООО Север" });
    const masked = customer(2, {
      name: "ООО Юг",
      can_open: false,
      logist_contact: null,
      logist_phone: null,
      logist_email: null,
      priority: null,
      stage_name: null,
    });
    useCustomersMock.mockReturnValue({
      data: { items: [open, masked], total: 2, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });

    renderWithProviders(<CustomersPage />, { route: "/customers?search=Север" });

    expect(screen.getByText("Клиенты")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Поиск" })).toHaveValue("Север");
    expect(useCustomersMock).toHaveBeenCalledWith("Север", null);
    expect(screen.getByRole("link", { name: /ООО Север/ })).toHaveAttribute("href", "/crm/leads/1");
    expect(screen.getByText("ООО Юг")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: /ООО Юг/ })).not.toBeInTheDocument();
    expect(screen.getByText("1-2 / 2")).toBeInTheDocument();
  });

  it("показывает состояние загрузки и сообщение для пустого результата", () => {
    useCustomersMock.mockReturnValue({ data: undefined, isLoading: true });
    const view = renderWithProviders(<CustomersPage />);

    expect(screen.getByText("Загрузка…")).toBeInTheDocument();

    useCustomersMock.mockReturnValue({
      data: { items: [], total: 0, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    view.rerender(<CustomersPage />);

    expect(screen.getByText("Клиенты не найдены.")).toBeInTheDocument();
    expect(screen.queryByText("Загрузка…")).not.toBeInTheDocument();
  });

  it("запрашивает следующую порцию клиентов по кнопке", async () => {
    const customers = Array.from({ length: 60 }, (_, index) => customer(index + 1));
    const fetchNextPage = vi.fn();
    useCustomersMock.mockReturnValue({
      data: { items: customers, total: 61, limit: 60 },
      isLoading: false,
      hasNextPage: true,
      isFetchingNextPage: false,
      fetchNextPage,
    });
    const user = userEvent.setup();

    renderWithProviders(<CustomersPage />);

    expect(screen.queryByText("Клиент 61")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 61" }));

    expect(fetchNextPage).toHaveBeenCalledOnce();
  });

  it("передаёт новый поисковый текст в запрос после небольшой задержки", async () => {
    useCustomersMock.mockReturnValue({
      data: { items: [], total: 0, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    renderWithProviders(<CustomersPage />);

    fireEvent.change(screen.getByRole("textbox", { name: "Поиск" }), {
      target: { value: "Транспорт" },
    });

    await waitFor(() => expect(useCustomersMock).toHaveBeenCalledWith("Транспорт", null));
  });

  it("переключатель состояния передаёт фильтр проигранных в запрос", async () => {
    useCustomersMock.mockReturnValue({
      data: { items: [], total: 0, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });
    const user = userEvent.setup();
    renderWithProviders(<CustomersPage />, { route: "/customers" });

    expect(useCustomersMock).toHaveBeenLastCalledWith("", null);

    await user.selectOptions(screen.getByRole("combobox", { name: "Показывать клиентов" }), "lost");
    await waitFor(() => expect(useCustomersMock).toHaveBeenLastCalledWith("", true));

    await user.selectOptions(
      screen.getByRole("combobox", { name: "Показывать клиентов" }),
      "active",
    );
    await waitFor(() => expect(useCustomersMock).toHaveBeenLastCalledWith("", false));
  });

  it("читает выбранный фильтр из адреса и игнорирует посторонние значения", () => {
    useCustomersMock.mockReturnValue({
      data: { items: [], total: 0, limit: 60 },
      isLoading: false,
      hasNextPage: false,
    });

    renderWithProviders(<CustomersPage />, { route: "/customers?view=lost" });
    expect(useCustomersMock).toHaveBeenLastCalledWith("", true);
    expect(screen.getByRole("combobox", { name: "Показывать клиентов" })).toHaveValue("lost");

    renderWithProviders(<CustomersPage />, { route: "/customers?view=постороннее" });
    expect(useCustomersMock).toHaveBeenLastCalledWith("", null);
  });
});
