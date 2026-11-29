/**
 * Списочное представление лидов: 370 строк, до сих пор без единого теста
 * (находка Т-05 ревью от 03.10.2026). Проверяется главное: таблица рисуется,
 * сортировка по заголовку работает, выбор строки включает панель действий.
 */
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";

import { LeadListView } from "./LeadListView";
import { renderWithProviders } from "@/test/utils";
import type { Lead } from "@/shared/types";

function lead(id: number, name: string, inn: string, priority = 0): Lead {
  return {
    id,
    name,
    inn,
    logist_contact: "Иван",
    logist_phone: "",
    logist_email: null,
    accountant_name: null,
    priority,
    is_archived: false,
    loss_reason_id: null,
    loss_reason_name: null,
    stage_id: 1,
    stage_name: "Новый",
    assigned_to_id: 1,
    assigned_to_email: "manager@crmdetroid.ru",
    assigned_to_name: "Мария Петрова",
    tags: [],
    created_at: "2026-10-01T10:00:00+03:00",
    updated_at: "2026-10-01T10:00:00+03:00",
  } as Lead;
}

const LEADS = [lead(1, "Бета", "7701234567"), lead(2, "Альфа", "7451234565", 3)];

function rowNames(): string[] {
  return screen
    .getAllByRole("row")
    .slice(1) // первая строка — заголовки
    .map((row) => within(row).getAllByRole("cell")[1]?.textContent?.trim() ?? "");
}

it("показывает лиды таблицей", () => {
  renderWithProviders(<LeadListView leads={LEADS} />);

  expect(screen.getByText("Бета")).toBeVisible();
  expect(screen.getByText("Альфа")).toBeVisible();
  expect(screen.getAllByText("Новый").length).toBeGreaterThan(0);
});

it("сортирует по названию при щелчке на заголовок", async () => {
  const user = userEvent.setup();
  renderWithProviders(<LeadListView leads={LEADS} />);

  await user.click(screen.getByRole("button", { name: /Название/ }));

  expect(rowNames()[0]).toBe("Альфа");
});

it("в новом виде сохраняет все восемь CRM-колонок и не выдаёт порцию за счётчик группы", () => {
  renderWithProviders(
    <LeadListView
      leads={LEADS}
      stages={[{ id: 1, name: "Новый", sequence: 1, color: "blue" }]}
      groupBy="stage"
      total={161}
      hasNextPage
      onLoadMore={() => undefined}
      newView
    />,
  );

  expect(screen.getAllByRole("columnheader")).toHaveLength(8);
  for (const heading of [
    "Название",
    "ИНН",
    "Контакт",
    "Теги",
    "Ответственный",
    "Этап",
    "Приоритет",
  ]) {
    expect(screen.getByRole("columnheader", { name: new RegExp(heading) })).toBeVisible();
  }
  expect(screen.getByText("7701234567")).toBeVisible();
  expect(screen.getByRole("button", { name: "Показать ещё 80 из 161" })).toBeVisible();

  const groupHeader = screen.getAllByText("Новый")[0]?.closest("tr");
  expect(groupHeader).not.toBeNull();
  expect(within(groupHeader!).queryByText("(2)")).not.toBeInTheDocument();
  expect(groupHeader).toHaveClass("crm-lead-list__group");
});

it("выделяет лиды и позволяет снять выделение без массового удаления", async () => {
  const user = userEvent.setup();
  renderWithProviders(<LeadListView leads={LEADS} newView />);

  await user.click(screen.getByRole("checkbox", { name: "Выбрать лид «Альфа»" }));

  expect(screen.getByText("Выбрано записей: 1")).toBeVisible();
  expect(screen.getByRole("row", { name: /Альфа/ })).toHaveAttribute("data-selected", "true");
  expect(screen.queryByRole("button", { name: /Удалить/ })).not.toBeInTheDocument();
  await user.click(screen.getByRole("button", { name: "Снять выделение" }));
  expect(screen.queryByText(/Выбрано записей:/)).not.toBeInTheDocument();
  expect(screen.getByRole("row", { name: /Альфа/ })).toHaveAttribute("data-selected", "false");
});

it("сохраняет трёхшаговую сортировку: по возрастанию, по убыванию и сброс", async () => {
  const user = userEvent.setup();
  renderWithProviders(<LeadListView leads={LEADS} />);
  const nameHeader = screen.getByRole("button", { name: /Название/ });

  await user.click(nameHeader);
  expect(rowNames()[0]).toBe("Альфа");
  await user.click(nameHeader);
  expect(rowNames()[0]).toBe("Бета");
  await user.click(nameHeader);
  expect(rowNames()[0]).toBe("Бета");
  expect(screen.getByRole("columnheader", { name: /Название/ })).not.toHaveAttribute("aria-sort");
});
