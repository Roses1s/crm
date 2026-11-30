import { screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import type { Customer } from "@/shared/types";
import { renderWithProviders } from "@/test/utils";

import { CustomerTable } from "./CustomerTable";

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
    logist_contact: "Контакт клиента",
    logist_phone: "+7 900 000-00-00",
    logist_email: "client@example.test",
    priority: 2,
    stage_name: "Переговоры",
    tags: [{ id: 1, name: "Крупный клиент", color: "#1e8449" }],
    updated_at: "2026-10-01T00:00:00Z",
    ...overrides,
  };
}

describe("Таблица клиентов нового вида", () => {
  it("сохраняет ссылки CRM, показывает проигрыш, тег, приоритет и неназначенного продавца", () => {
    renderWithProviders(
      <CustomerTable
        customers={[
          customer(1, { name: "ООО Север" }),
          customer(2, {
            name: "ООО Юг",
            is_archived: true,
            loss_reason_name: "Отказ СБ",
            assigned_to_id: null,
            assigned_to_name: null,
            tags: [],
          }),
        ]}
      />,
    );

    expect(screen.getByRole("link", { name: "ООО Север" })).toHaveAttribute("href", "/crm/leads/1");
    expect(screen.getByText("Крупный клиент")).toBeInTheDocument();
    expect(screen.getAllByText("Переговоры")).toHaveLength(2);
    expect(screen.getByText("Отказ СБ")).toBeInTheDocument();
    expect(screen.getByText("Не назначен")).toBeInTheDocument();
    expect(screen.getAllByLabelText("Приоритет: 2 из 3")).toHaveLength(2);
    expect(screen.getByRole("link", { name: "ООО Юг" })).toHaveAttribute("href", "/crm/leads/2");
  });

  it("не использует роль или заполненные поля вместо can_open", () => {
    const { container } = renderWithProviders(
      <CustomerTable
        customers={[
          customer(8, {
            name: "Закрытая компания",
            can_open: false,
            is_archived: true,
            loss_reason_name: "СЕКРЕТНАЯ ПРИЧИНА",
            logist_contact: "СЕКРЕТНЫЙ КОНТАКТ",
            logist_phone: "+7 900 000-00-00",
            logist_email: "secret@example.test",
            priority: 3,
            stage_name: "СЕКРЕТНЫЙ ЭТАП",
            tags: [{ id: 99, name: "СЕКРЕТНЫЙ ТЕГ", color: "#1e8449" }],
          }),
        ]}
      />,
    );

    expect(screen.queryByRole("link")).not.toBeInTheDocument();
    expect(screen.getByText("Закрытая компания")).toBeInTheDocument();
    expect(screen.getByText("Проигрыш")).toBeInTheDocument();
    expect(screen.getByLabelText("Доступ к карточке закрыт")).toBeInTheDocument();
    expect(container.textContent).not.toContain("СЕКРЕТНАЯ");
    expect(container.textContent).not.toContain("СЕКРЕТНЫЙ");
    expect(container.textContent).not.toContain("secret@example.test");
    expect(container.innerHTML).not.toContain("+7 900 000-00-00");
    expect(screen.queryByLabelText("Приоритет: 3 из 3")).not.toBeInTheDocument();
  });
});
