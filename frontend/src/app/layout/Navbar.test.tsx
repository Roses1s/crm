import { act, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

import { AppShell } from "@/app/layout/AppShell";
import { Navbar } from "@/app/layout/Navbar";
import { writeUiView } from "@/shared/lib/ui-view";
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

afterEach(() => {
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

  it("переключает вид отдельно от темы и восстанавливает выбор после повторного входа", async () => {
    localStorage.setItem("crm-theme", "dark");
    document.documentElement.classList.add("dark");
    const user = userEvent.setup();
    const firstRender = renderWithProviders(<Navbar />);

    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    const viewSwitch = screen.getByRole("switch", { name: "Новый вид" });
    expect(viewSwitch).toHaveAttribute("aria-checked", "false");
    expect(screen.getByText("Старый вид")).toBeInTheDocument();

    await user.click(viewSwitch);
    await waitFor(() => expect(viewSwitch).toHaveAttribute("aria-checked", "true"));
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(localStorage.getItem("crm.ui.1.v1")).toBe("new");
    expect(localStorage.getItem("crm-theme")).toBe("dark");
    expect(document.documentElement).toHaveClass("dark");

    firstRender.unmount();
    renderWithProviders(<Navbar />);
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    const restoredSwitch = screen.getByRole("switch", { name: "Новый вид" });
    expect(restoredSwitch).toHaveAttribute("aria-checked", "true");
    await user.click(restoredSwitch);
    await waitFor(() => expect(restoredSwitch).toHaveAttribute("aria-checked", "false"));
    expect(document.documentElement).toHaveAttribute("data-ui", "old");
    expect(localStorage.getItem("crm.ui.1.v1")).toBe("old");
  });

  it("читает отдельное предпочтение при смене пользователя", async () => {
    localStorage.setItem("crm.ui.1.v1", "new");
    const user = userEvent.setup();
    const view = renderWithProviders(<Navbar />);
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
      "aria-checked",
      "true",
    );

    mockedUser.data.id = 2;
    view.rerender(<Navbar />);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
        "aria-checked",
        "false",
      ),
    );
    expect(document.documentElement).toHaveAttribute("data-ui", "old");

    mockedUser.data.id = 1;
    view.rerender(<Navbar />);
    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );
  });

  it("при повреждённом значении безопасно оставляет старый вид", async () => {
    localStorage.setItem("crm.ui.1.v1", "not-a-view");
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);

    await user.click(screen.getByRole("button", { name: "Меню профиля" }));

    expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    expect(document.documentElement).toHaveAttribute("data-ui", "old");
  });

  it("при недоступном localStorage не включает новый вид", async () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    const user = userEvent.setup();
    const rendered = renderWithProviders(<Navbar />);

    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    await user.click(screen.getByRole("switch", { name: "Новый вид" }));

    expect(document.documentElement).toHaveAttribute("data-ui", "old");
    expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    rendered.unmount();
    vi.restoreAllMocks();
    writeUiView(1, "old");
  });

  it("при ошибке записи сразу возвращается к старому виду", async () => {
    localStorage.setItem("crm.ui.1.v1", "new");
    const user = userEvent.setup();
    const rendered = renderWithProviders(<Navbar />);
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });

    await user.click(screen.getByRole("switch", { name: "Новый вид" }));

    expect(document.documentElement).toHaveAttribute("data-ui", "old");
    expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
      "aria-checked",
      "false",
    );
    rendered.unmount();
    vi.restoreAllMocks();
    writeUiView(1, "old");
  });

  it("синхронизирует переключатель при изменении предпочтения в другой вкладке", async () => {
    const user = userEvent.setup();
    renderWithProviders(<Navbar />);
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));

    localStorage.setItem("crm.ui.1.v1", "new");
    act(() => {
      window.dispatchEvent(new StorageEvent("storage", { key: "crm.ui.1.v1", newValue: "new" }));
    });

    await waitFor(() =>
      expect(screen.getByRole("switch", { name: "Новый вид" })).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
  });

  it("переключение вида не пересоздаёт форму и не теряет черновик", async () => {
    const onMount = vi.fn();
    const user = userEvent.setup();
    renderWithProviders(
      <AppShell>
        <DraftProbe onMount={onMount} />
      </AppShell>,
    );

    const draft = screen.getByRole("textbox", { name: "Черновик формы" });
    await user.type(draft, "Неотправленный черновик");
    await user.click(screen.getByRole("button", { name: "Меню профиля" }));
    await user.click(screen.getByRole("switch", { name: "Новый вид" }));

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
});
