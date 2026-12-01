import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { AppShell } from "@/app/layout/AppShell";
import { Navbar } from "@/app/layout/Navbar";
import { renderWithProviders } from "@/test/utils";

const mockedUser = vi.hoisted(() => ({
  data: {
    id: 1 as number,
    email: "ivanov@crmdetroid.ru",
    first_name: "Иван",
    last_name: "Иванов",
    role: "manager" as "manager" | "admin",
    is_active: true,
  },
}));

vi.mock("@/shared/api/hooks", () => ({
  logout: vi.fn(),
  useMe: () => ({ data: mockedUser.data }),
}));

vi.mock("@/shared/lib/theme", () => ({
  toggleTheme: vi.fn(),
  useTheme: () => "dark",
}));

const ORIGINAL_INNER_WIDTH = window.innerWidth;

afterEach(() => {
  Object.defineProperty(window, "innerWidth", {
    configurable: true,
    value: ORIGINAL_INNER_WIDTH,
  });
  window.dispatchEvent(new Event("resize"));
  vi.restoreAllMocks();
  mockedUser.data.id = 1;
  mockedUser.data.role = "manager";
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
  document.documentElement.classList.remove("dark");
});

function CurrentPath() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function DraftProbe({ onMount }: { onMount: () => void }) {
  const [draft, setDraft] = useState("");
  useEffect(() => {
    onMount();
  }, [onMount]);
  return (
    <label>
      Черновик формы
      <input
        aria-label="Черновик формы"
        value={draft}
        onChange={(event) => setDraft(event.target.value)}
      />
    </label>
  );
}

describe("меню профиля", () => {
  it("показывает ФИО и закрывается повторным кликом, снаружи и по Escape", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    expect(screen.getByText("Иванов Иван")).toBeInTheDocument();
    const avatar = screen.getByRole("button", { name: "Меню профиля" });

    await user.click(avatar);
    expect(screen.getByRole("menu")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Панель управления" })).not.toBeInTheDocument();

    await user.click(avatar);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(avatar);
    await user.click(document.body);
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();

    await user.click(avatar);
    await user.keyboard("{Escape}");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("показывает ссылку панели администратору и переводит на /admin", async () => {
    mockedUser.data.role = "admin";
    const user = userEvent.setup();
    renderWithProviders(
      <>
        <Navbar />
        <CurrentPath />
      </>,
      { route: "/crm" },
    );

    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    await user.click(screen.getByRole("button", { name: "Панель управления" }));

    expect(screen.getByTestId("current-path")).toHaveTextContent("/admin");
    expect(screen.queryByRole("menu")).not.toBeInTheDocument();
  });

  it("всегда показывает новый вид и не предлагает возврат к сохранённому старому", async () => {
    localStorage.setItem("crm.ui.1.v1", "old");
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/crm" },
    );

    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(document.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));

    expect(screen.queryByRole("switch", { name: "Новый вид" })).not.toBeInTheDocument();
    expect(screen.queryByText("Старый вид")).not.toBeInTheDocument();
    expect(localStorage.getItem("crm.ui.1.v1")).toBe("old");
  });

  it("ошибки хранилища и событие другой вкладки не меняют новый вид", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/crm" },
    );

    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    expect(screen.queryByRole("switch", { name: "Новый вид" })).not.toBeInTheDocument();
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(setItem).not.toHaveBeenCalled();

    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "crm.ui.1.v1", newValue: "old" }));
    });
    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
  });

  it("открытие меню профиля не пересоздаёт форму и не теряет черновик", async () => {
    const onMount = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <DraftProbe onMount={onMount} />
      </AppShell>,
      { route: "/crm" },
    );

    const draft = screen.getByRole("textbox", { name: "Черновик формы" });
    await user.type(draft, "Неотправленный черновик");
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    expect(screen.queryByRole("switch", { name: "Новый вид" })).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));

    expect(draft).toHaveValue("Неотправленный черновик");
    expect(onMount).toHaveBeenCalledTimes(1);
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
  });

  it("закрывает мобильное меню отдельной кнопкой-фоном", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    await user.click(screen.getByRole("button", { name: "Меню" }));
    expect(screen.getByRole("dialog", { name: "Навигационное меню" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Закрыть меню нажатием на фон" }));
    expect(screen.queryByRole("dialog", { name: "Навигационное меню" })).not.toBeInTheDocument();
  });

  it("в новом виде показывает настоящие разделы и сохраняет сворачивание панели", async () => {
    const user = userEvent.setup();
    const app = renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/customers" },
    );

    const navigation = screen.getByRole("navigation", { name: "Основные разделы" });
    expect(document.querySelector(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
    expect(navigation).toBeVisible();
    expect(screen.getByRole("link", { name: "CRM" })).toHaveAttribute("href", "/crm");
    expect(screen.getByRole("link", { name: "Клиенты" })).toHaveAttribute("aria-current", "page");
    expect(screen.getByRole("link", { name: "Заявки" })).toHaveAttribute("href", "/shipments");
    expect(screen.getByRole("link", { name: "Бухгалтерия" })).toHaveAttribute(
      "href",
      "/accounting",
    );
    expect(screen.queryByRole("link", { name: "Администрирование" })).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Приложения" })).toHaveAttribute("href", "/");
    expect(screen.queryByRole("button", { name: "Новый" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Свернуть меню" }));
    expect(document.querySelector(".nv-shell-sidebar")).toHaveAttribute("data-collapsed", "true");
    expect(localStorage.getItem("crm.sidebar.1.v1")).toBe("collapsed");

    app.unmount();
    renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/customers" },
    );
    expect(document.querySelector(".nv-shell-sidebar")).toHaveAttribute("data-collapsed", "true");
  });

  it("показывает администрирование только администратору и не меняет меню профиля", async () => {
    mockedUser.data.role = "admin";
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/admin/users" },
    );

    expect(screen.getByRole("link", { name: "Администрирование" })).toHaveAttribute(
      "href",
      "/admin",
    );
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    expect(screen.getByRole("menu")).toBeVisible();
    expect(screen.getByRole("button", { name: "Панель управления" })).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Тёмный режим" })).toBeInTheDocument();
    expect(screen.queryByRole("switch", { name: "Новый вид" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Выйти" })).toBeInTheDocument();
  });

  it("мобильная шторка нового вида удерживает клавиатурный фокус и закрывается по Escape", async () => {
    Object.defineProperty(window, "innerWidth", { configurable: true, value: 390 });
    window.dispatchEvent(new Event("resize"));
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <main>Содержимое CRM</main>
      </AppShell>,
      { route: "/crm" },
    );

    const openMenu = screen.getByRole("button", { name: "Открыть меню" });
    await user.click(openMenu);
    const dialog = screen.getByRole("dialog", { name: "Навигация CRM" });
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(screen.getByRole("button", { name: "Закрыть меню" })).toBeInTheDocument();

    const focusable = [
      ...dialog.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
      ),
    ].filter((element) => {
      const style = window.getComputedStyle(element);
      return element.tabIndex >= 0 && style.display !== "none" && style.visibility !== "hidden";
    });
    const first = focusable[0];
    const last = focusable[focusable.length - 1];
    expect(first).toHaveFocus();

    await user.keyboard("{Shift>}{Tab}{/Shift}");
    expect(last).toHaveFocus();
    await user.keyboard("{Tab}");
    expect(first).toHaveFocus();

    await user.keyboard("{Escape}");
    expect(screen.queryByRole("dialog", { name: "Навигация CRM" })).not.toBeInTheDocument();
    expect(openMenu).toHaveFocus();
  });
});
