import userEvent from "@testing-library/user-event";
import { fireEvent, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AppShell, ControlPanel } from "@/app/layout/AppShell";
import { renderWithProviders } from "@/test/utils";

const mockedUser = vi.hoisted(() => ({
  data: {
    id: 1,
    email: "manager@example.com",
    first_name: "Анна",
    last_name: "Сотрудник",
    role: "manager",
    is_active: true,
  },
}));

vi.mock("@/shared/api/hooks", () => ({
  logout: vi.fn(),
  useMe: () => ({ data: mockedUser.data }),
}));

vi.mock("@/shared/lib/theme", () => ({
  toggleTheme: vi.fn(),
  useTheme: () => "light",
}));

afterEach(() => {
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
});

describe("панель управления", () => {
  it("держит поиск нейтральным до получения фокуса", () => {
    renderWithProviders(<ControlPanel onSearch={vi.fn()} />);

    const search = screen.getByRole("textbox", { name: "Поиск" });
    const frame = search.parentElement;

    expect(frame).toHaveClass("border-odoo-border");
    expect(frame).toHaveClass("focus-within:border-odoo-accent-line/70");
    expect(frame).toHaveClass("focus-within:ring-odoo-accent-line/20");
  });

  it("сохраняет обработчики экрана в единственной верхней строке нового вида", async () => {
    const user = userEvent.setup();
    const onNew = vi.fn();
    const onSearch = vi.fn();
    const onSettings = vi.fn();
    const onNextPage = vi.fn();
    const onView = vi.fn();
    const { container } = renderWithProviders(
      <AppShell>
        <ControlPanel
          title="Рабочий экран"
          onNew={onNew}
          onSearch={onSearch}
          search=""
          searchSuggestions={<div role="listbox" aria-label="Подсказки сотрудников" />}
          onSettings={onSettings}
          stats={<span>Настоящие показатели экрана</span>}
          pager={
            <button type="button" onClick={onNextPage}>
              Следующая страница
            </button>
          }
          count={4}
          loadedCount={2}
          view="list"
          onView={onView}
        />
      </AppShell>,
      { route: "/crm" },
    );

    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
    expect(container.querySelectorAll(".nv-control-panel")).toHaveLength(1);
    expect(container.querySelectorAll(".nv-shell-breadcrumb")).toHaveLength(0);
    expect(screen.getByText("Рабочий экран")).toBeVisible();
    expect(screen.getByRole("listbox", { name: "Подсказки сотрудников" })).toBeInTheDocument();
    expect(screen.getByText("Настоящие показатели экрана")).toBeInTheDocument();
    expect(screen.getByText("1-2 / 4")).toBeVisible();
    expect(screen.getByRole("button", { name: "Список" })).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Новый" }));
    fireEvent.change(screen.getByRole("textbox", { name: "Поиск" }), {
      target: { value: "Клиенты" },
    });
    await user.click(screen.getByRole("button", { name: "Параметры поиска" }));
    await user.click(screen.getByRole("button", { name: "Настройки" }));
    await user.click(screen.getByRole("button", { name: "Следующая страница" }));
    await user.click(screen.getByRole("button", { name: "Канбан" }));

    expect(onNew).toHaveBeenCalledOnce();
    expect(onSearch).toHaveBeenLastCalledWith("Клиенты");
    expect(onSettings).toHaveBeenCalledTimes(2);
    expect(onNextPage).toHaveBeenCalledOnce();
    expect(onView).toHaveBeenCalledWith("kanban");
  });

  it("включает новый каркас по умолчанию и игнорирует сохранённый старый вид", () => {
    localStorage.setItem("crm.ui.1.v1", "old");
    const { container } = renderWithProviders(
      <AppShell>
        <ControlPanel title="CRM" onSettings={vi.fn()} onSearch={vi.fn()} />
      </AppShell>,
      { route: "/crm" },
    );

    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
    expect(container.querySelector(".nv-shell-sidebar")).toBeInTheDocument();
  });

  it("сохраняет legacy-оболочку лаунчера как согласованное исключение", () => {
    const { container } = renderWithProviders(
      <AppShell>
        <ControlPanel title="Приложения" />
      </AppShell>,
      { route: "/" },
    );

    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(container.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "legacy");
    expect(container.querySelector(".nv-shell-sidebar")).not.toBeInTheDocument();
  });
});
