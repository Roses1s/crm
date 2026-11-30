import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { UsersPage } from "./UsersPage";
import { writeUiView, uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { authRoute, renderAdminPage, ADMIN_TEST_USER } from "@/test/admin";
import { startFakeApi, type FakeServer } from "@/test/fake-api";

const USERS = [
  {
    id: 1,
    email: "admin@example.com",
    first_name: "Админ",
    last_name: "Админов",
    role: "admin",
    is_active: true,
  },
  {
    id: 2,
    email: "manager@example.com",
    first_name: "Пётр",
    last_name: "Петров",
    role: "manager",
    is_active: true,
  },
];
const UI_VIEWS: readonly UiView[] = ["old", "new"];

type Deferred = { promise: Promise<void>; resolve: () => void };

function deferred(): Deferred {
  let resolve!: () => void;
  const promise = new Promise<void>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}

let server: FakeServer | undefined;
afterEach(() => {
  server?.restore();
  server = undefined;
  vi.restoreAllMocks();
});

async function expectUiView(view: UiView) {
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
  expect(window.localStorage.getItem(uiViewStorageKey(ADMIN_TEST_USER.id))).toBe(view);
}

function startUsersApi(extra: Parameters<typeof startFakeApi>[0] = [], initialUsers = USERS) {
  let users = initialUsers.map((user) => ({ ...user }));
  server = startFakeApi([authRoute(), ...extra, { path: "/admin/users", response: () => users }]);
  return {
    get users() {
      return users;
    },
    setUsers(next: typeof users) {
      users = next;
    },
  };
}

for (const view of UI_VIEWS) {
  describe(`Пользователи — вид «${view}»`, () => {
    it("показывает задержанный ответ, не выдавая загрузку за пустой список", async () => {
      const response = deferred();
      startUsersApi([
        {
          path: "/admin/users",
          response: async () => {
            await response.promise;
            return USERS;
          },
        },
      ]);
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await waitFor(() => expect(server?.called("GET", "/admin/users")).toBe(true));
      if (view === "new") {
        expect(await screen.findByRole("status")).toHaveTextContent("Загрузка пользователей…");
      } else {
        expect(screen.queryByText("Загрузка пользователей…")).not.toBeInTheDocument();
      }
      expect(screen.queryByText("Список пользователей пуст")).not.toBeInTheDocument();

      await act(async () => response.resolve());
      expect(await screen.findByText("manager@example.com")).toBeVisible();
      expect(screen.queryByText("Загрузка пользователей…")).not.toBeInTheDocument();
    });

    it("отличает ошибку списка от успешно полученного пустого списка", async () => {
      startUsersApi([
        {
          path: "/admin/users",
          status: 503,
          response: { detail: "Сервис пользователей временно недоступен" },
        },
      ]);
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await waitFor(() => expect(server?.called("GET", "/admin/users")).toBe(true));
      if (view === "new") {
        expect(await screen.findByRole("alert")).toHaveTextContent(
          "Не удалось загрузить пользователей.",
        );
        expect(screen.queryByText("Список пользователей пуст")).not.toBeInTheDocument();
      } else {
        expect(screen.queryByText("Не удалось загрузить пользователей.")).not.toBeInTheDocument();
        expect(screen.queryByText("Список пользователей пуст")).not.toBeInTheDocument();
      }
    });

    it("показывает пустое состояние только после успешного пустого ответа", async () => {
      startUsersApi([], []);
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      if (view === "new") {
        expect(await screen.findByText("Список пользователей пуст")).toBeVisible();
      } else {
        await waitFor(() => expect(server?.called("GET", "/admin/users")).toBe(true));
        expect(screen.queryByText("Список пользователей пуст")).not.toBeInTheDocument();
      }
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("создаёт пользователя с точным payload через настоящий хук и HTTP-клиент", async () => {
      let users = USERS.map((user) => ({ ...user }));
      server = startFakeApi([
        authRoute(),
        { path: "/admin/users", response: () => users },
        {
          method: "POST",
          path: "/admin/users",
          status: 201,
          response: (body: unknown) => {
            const created = { id: 3, ...(body as object), is_active: true };
            users = [...users, created as (typeof users)[number]];
            return created;
          },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("admin@example.com");
      expect(screen.queryByPlaceholderText("email")).not.toBeInTheDocument();
      await user.click(screen.getByRole("button", { name: "Создать" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      await user.type(within(dialog).getByLabelText("Email"), "new@example.com");
      await user.type(within(dialog).getByLabelText("Имя"), "Новый");
      await user.type(within(dialog).getByLabelText("Фамилия"), "Сотрудник");
      await user.type(within(dialog).getByLabelText("Пароль"), "Secret123");
      await user.click(within(dialog).getByRole("button", { name: "Создать" }));

      await waitFor(() => expect(server?.called("POST", "/admin/users")).toBe(true));
      const createCall = server?.calls.find(
        (call) => call.method === "POST" && call.url.endsWith("/admin/users"),
      );
      expect(createCall?.body).toEqual({
        email: "new@example.com",
        first_name: "Новый",
        last_name: "Сотрудник",
        role: "manager",
        password: "Secret123",
      });
      expect(await screen.findByText("new@example.com")).toBeVisible();
      expect(await screen.findByRole("button", { name: "Создать" })).toBeVisible();
    });

    it("запрещает отправку email в поле имени и в поле фамилии", async () => {
      startUsersApi();
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });
      await expectUiView(view);
      await screen.findByText("admin@example.com");
      await user.click(screen.getByRole("button", { name: "Создать" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      const email = within(dialog).getByLabelText("Email");
      const firstName = within(dialog).getByLabelText("Имя");
      const lastName = within(dialog).getByLabelText("Фамилия");
      const password = within(dialog).getByLabelText("Пароль");
      const submit = within(dialog).getByRole("button", { name: "Создать" });
      await user.type(email, "new@example.com");
      await user.type(password, "Secret123");
      await user.type(firstName, "name@example.com");
      expect(firstName).toHaveAttribute("aria-invalid", "true");
      expect(within(dialog).getByText(/Похоже, это email/)).toBeVisible();
      expect(submit).toBeDisabled();

      await user.clear(firstName);
      await user.type(firstName, "Новый");
      await user.type(lastName, "surname@example.com");
      expect(lastName).toHaveAttribute("aria-invalid", "true");
      expect(submit).toBeDisabled();
      expect(server?.called("POST", "/admin/users")).toBe(false);

      await user.clear(lastName);
      await user.type(lastName, "Сотрудник");
      expect(submit).toBeEnabled();
      expect(server?.called("POST", "/admin/users")).toBe(false);
    });

    it("показывает серверный конфликт email и сохраняет введённый черновик", async () => {
      startUsersApi([
        {
          method: "POST",
          path: "/admin/users",
          status: 409,
          response: { detail: "Адрес электронной почты уже занят" },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });
      await expectUiView(view);
      await screen.findByText("admin@example.com");
      await user.click(screen.getByRole("button", { name: "Создать" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      const email = within(dialog).getByLabelText("Email");
      const firstName = within(dialog).getByLabelText("Имя");
      const lastName = within(dialog).getByLabelText("Фамилия");
      const password = within(dialog).getByLabelText("Пароль");
      await user.type(email, "admin@example.com");
      await user.type(firstName, "Черновик");
      await user.type(lastName, "Сотрудник");
      await user.type(password, "Secret123");
      await user.click(within(dialog).getByRole("button", { name: "Создать" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Пользователь с таким email уже существует",
      );
      expect(email).toHaveValue("admin@example.com");
      expect(firstName).toHaveValue("Черновик");
      expect(lastName).toHaveValue("Сотрудник");
      expect(password).toHaveValue("Secret123");
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);
      expect(server?.calls.find((call) => call.method === "POST")?.body).toEqual({
        email: "admin@example.com",
        first_name: "Черновик",
        last_name: "Сотрудник",
        role: "manager",
        password: "Secret123",
      });
    });

    it("блокирует повторное создание, пока настоящий POST ожидает ответ", async () => {
      const response = deferred();
      let users = USERS.map((user) => ({ ...user }));
      server = startFakeApi([
        authRoute(),
        { path: "/admin/users", response: () => users },
        {
          method: "POST",
          path: "/admin/users",
          status: 201,
          response: async (body: unknown) => {
            await response.promise;
            const created = { id: 3, ...(body as object), is_active: true };
            users = [...users, created as (typeof users)[number]];
            return created;
          },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });
      await expectUiView(view);
      await screen.findByText("admin@example.com");
      await user.click(screen.getByRole("button", { name: "Создать" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      await user.type(within(dialog).getByLabelText("Email"), "pending@example.com");
      await user.type(within(dialog).getByLabelText("Пароль"), "Secret123");
      await user.click(within(dialog).getByRole("button", { name: "Создать" }));
      await waitFor(() => expect(server?.called("POST", "/admin/users")).toBe(true));

      const pendingButton = within(dialog).getByRole("button", { name: "Сохранение…" });
      expect(pendingButton).toBeDisabled();
      await user.click(pendingButton);
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);

      await act(async () => response.resolve());
      expect(await screen.findByText("pending@example.com")).toBeVisible();
      expect(screen.queryByRole("dialog", { name: "Карточка сотрудника" })).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);
    });

    it("блокирует повторное сохранение редактирования до ответа PATCH", async () => {
      const response = deferred();
      let users = USERS.map((user) => ({ ...user }));
      server = startFakeApi([
        authRoute(),
        { path: "/admin/users", response: () => users },
        {
          method: "PATCH",
          path: "/admin/users/2",
          response: async (body: unknown) => {
            await response.promise;
            const updated = {
              ...users.find((candidate) => candidate.id === 2)!,
              ...(body as object),
            };
            users = users.map((candidate) => (candidate.id === 2 ? updated : candidate));
            return updated;
          },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });
      await expectUiView(view);
      await screen.findByText("manager@example.com");
      const row = screen.getByText("manager@example.com").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      await user.clear(within(dialog).getByLabelText("Имя"));
      await user.type(within(dialog).getByLabelText("Имя"), "Пётр Изменённый");
      await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));
      await waitFor(() => expect(server?.called("PATCH", "/admin/users/2")).toBe(true));

      const pendingButton = within(dialog).getByRole("button", { name: "Сохранение…" });
      expect(pendingButton).toBeDisabled();
      await user.click(pendingButton);
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);

      await act(async () => response.resolve());
      expect(await screen.findByText("Пётр Изменённый Петров")).toBeVisible();
      expect(screen.queryByRole("dialog", { name: "Карточка сотрудника" })).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    });

    it("сохраняет изменённые значения точным PATCH без пустого пароля и статуса", async () => {
      let users = USERS.map((user) => ({ ...user }));
      server = startFakeApi([
        authRoute(),
        { path: "/admin/users", response: () => users },
        {
          method: "PATCH",
          path: "/admin/users/2",
          response: (body: unknown) => {
            const updated = {
              ...users.find((candidate) => candidate.id === 2)!,
              ...(body as object),
            };
            users = users.map((candidate) => (candidate.id === 2 ? updated : candidate));
            return updated;
          },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("manager@example.com");
      const row = screen.getByText("manager@example.com").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));

      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      const email = within(dialog).getByLabelText("Email") as HTMLInputElement;
      const firstName = within(dialog).getByLabelText("Имя");
      const lastName = within(dialog).getByLabelText("Фамилия");
      const password = within(dialog).getByLabelText(
        "Новый пароль (пусто = не менять)",
      ) as HTMLInputElement;
      expect(email.value).toBe("manager@example.com");
      expect(password.value).toBe("");
      await user.clear(email);
      await user.type(email, "manager.updated@example.com");
      await user.clear(firstName);
      await user.type(firstName, "Пётр Иванов");
      await user.clear(lastName);
      await user.type(lastName, "Сидоров");
      await user.selectOptions(within(dialog).getByLabelText("Роль"), "admin");
      await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));

      await waitFor(() => expect(server?.called("PATCH", "/admin/users/2")).toBe(true));
      const patchCall = server?.calls.find(
        (call) => call.method === "PATCH" && call.url.endsWith("/admin/users/2"),
      );
      expect(patchCall?.body).toEqual({
        email: "manager.updated@example.com",
        first_name: "Пётр Иванов",
        last_name: "Сидоров",
        role: "admin",
      });
      expect(patchCall?.body).not.toHaveProperty("password");
      expect(patchCall?.body).not.toHaveProperty("is_active");
      expect(await screen.findByText("manager.updated@example.com")).toBeVisible();
      expect(screen.queryByRole("dialog", { name: "Карточка сотрудника" })).not.toBeInTheDocument();
    });

    it("сохраняет окно и черновик при смене вида, не отправляя мутацию", async () => {
      startUsersApi();
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("manager@example.com");
      await user.click(screen.getByRole("button", { name: "Создать" }));
      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      const email = within(dialog).getByLabelText("Email") as HTMLInputElement;
      await user.type(email, "draft@example.com");

      await act(async () => {
        writeUiView(ADMIN_TEST_USER.id, view === "old" ? "new" : "old");
      });
      await expectUiView(view === "old" ? "new" : "old");
      expect(
        within(screen.getByRole("dialog", { name: "Карточка сотрудника" })).getByLabelText("Email"),
      ).toHaveValue("draft@example.com");
      expect(server?.calls.some((call) => call.method === "POST" || call.method === "PATCH")).toBe(
        false,
      );
      expect(screen.getByRole("dialog", { name: "Карточка сотрудника" })).toBeVisible();
    });

    it("оставляет window.confirm и передаёт серверное ограничение удаления", async () => {
      startUsersApi([
        {
          method: "DELETE",
          path: "/admin/users/2",
          status: 400,
          response: { detail: "Пользователя нельзя удалить по действующим правилам" },
        },
      ]);
      const confirm = vi.spyOn(window, "confirm");
      confirm.mockReturnValueOnce(false).mockReturnValueOnce(true);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("manager@example.com");
      const row = screen.getByText("manager@example.com").closest("tr")!;
      const deleteButton = within(row).getByRole("button", { name: "Удалить" });
      await user.click(deleteButton);
      expect(confirm).toHaveBeenCalledWith("Удалить manager@example.com?");
      expect(server?.called("DELETE", "/admin/users/2")).toBe(false);

      await user.click(deleteButton);
      await waitFor(() => expect(server?.called("DELETE", "/admin/users/2")).toBe(true));
      const deleteCall = server?.calls.find(
        (call) => call.method === "DELETE" && call.url.endsWith("/admin/users/2"),
      );
      expect(deleteCall?.body).toBeUndefined();
      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Пользователя нельзя удалить по действующим правилам",
      );
      expect(server?.calls.some((call) => call.method === "PATCH")).toBe(false);
    });

    it("передаёт серверный запрет на снятие роли единственного администратора без поля активности", async () => {
      startUsersApi([
        {
          method: "PATCH",
          path: "/admin/users/1",
          status: 400,
          response: { detail: "Последний администратор не может сменить роль" },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("admin@example.com");
      const row = screen.getByText("admin@example.com").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));
      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      await user.selectOptions(within(dialog).getByLabelText("Роль"), "manager");
      await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));

      await waitFor(() => expect(server?.called("PATCH", "/admin/users/1")).toBe(true));
      const patchCall = server?.calls.find(
        (call) => call.method === "PATCH" && call.url.endsWith("/admin/users/1"),
      );
      expect(patchCall?.body).toEqual({
        email: "admin@example.com",
        first_name: "Админ",
        last_name: "Админов",
        role: "manager",
      });
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Последний администратор не может сменить роль",
      );
    });

    it("сохраняет валидацию сервера пароля без нового клиентского правила", async () => {
      startUsersApi([
        {
          method: "POST",
          path: "/admin/users",
          status: 422,
          response: { detail: "Проверьте поля: email и пароль от 8 символов" },
        },
      ]);
      const user = userEvent.setup();
      renderAdminPage(<UsersPage />, { view, route: "/admin/users" });

      await expectUiView(view);
      await screen.findByText("admin@example.com");
      await user.click(screen.getByRole("button", { name: "Создать" }));
      const dialog = await screen.findByRole("dialog", { name: "Карточка сотрудника" });
      await user.type(within(dialog).getByLabelText("Email"), "short@example.com");
      await user.type(within(dialog).getByLabelText("Пароль"), "short");
      await user.click(within(dialog).getByRole("button", { name: "Создать" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Проверьте поля: email и пароль от 8 символов",
      );
      const createCall = server?.calls.find(
        (call) => call.method === "POST" && call.url.endsWith("/admin/users"),
      );
      expect(createCall?.body).toEqual({
        email: "short@example.com",
        first_name: "",
        last_name: "",
        role: "manager",
        password: "short",
      });
    });
  });
}
