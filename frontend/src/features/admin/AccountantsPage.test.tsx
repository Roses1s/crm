import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";
import { z } from "zod";

import { AccountantsPage } from "./AccountantsPage";
import { api } from "@/shared/api/client";
import { uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { authRoute, renderAdminPage, ADMIN_TEST_USER } from "@/test/admin";
import { startFakeApi, type FakeServer } from "@/test/fake-api";

const INITIAL_ACCOUNTANTS = [
  { id: 1, name: "Пухова Елена Витальевна", is_active: true },
  { id: 2, name: "Архивный бухгалтер", is_active: false },
];
const HISTORICAL_ASSIGNMENT = { accountant_name: "Пухова Елена Витальевна" };
const assignmentSchema = z.object({ accountant_name: z.string().nullable() });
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
});

async function expectUiView(view: UiView) {
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
  expect(window.localStorage.getItem(uiViewStorageKey(ADMIN_TEST_USER.id))).toBe(view);
}

type AccountantRequestOptions = {
  gate?: Promise<void>;
  error?: { status: number; detail: string };
};

type AccountantApiOptions = {
  initialAccountants?: typeof INITIAL_ACCOUNTANTS;
  create?: AccountantRequestOptions;
  update?: AccountantRequestOptions;
  archive?: AccountantRequestOptions;
  restore?: AccountantRequestOptions;
};

function responseError({ status, detail }: { status: number; detail: string }): Response {
  return new Response(JSON.stringify({ detail }), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

function startAccountantApi({
  initialAccountants = INITIAL_ACCOUNTANTS,
  create,
  update,
  archive,
  restore,
}: AccountantApiOptions = {}) {
  let accountants = initialAccountants.map((accountant) => ({ ...accountant }));
  server = startFakeApi([
    authRoute(),
    { path: "/admin/accountants", response: () => accountants },
    {
      path: "/crm/leads/99",
      response: () => HISTORICAL_ASSIGNMENT,
    },
    {
      method: "POST",
      path: "/admin/accountants/1/restore",
      response: async () => {
        if (restore?.gate) await restore.gate;
        if (restore?.error) return responseError(restore.error);
        accountants = accountants.map((accountant) =>
          accountant.id === 1 ? { ...accountant, is_active: true } : accountant,
        );
        return accountants.find((accountant) => accountant.id === 1);
      },
    },
    {
      method: "POST",
      path: "/admin/accountants",
      status: 201,
      response: async (body: unknown) => {
        if (create?.gate) await create.gate;
        if (create?.error) return responseError(create.error);
        const created = {
          id: 3,
          name: (body as { name: string }).name,
          is_active: true,
        };
        accountants = [...accountants, created];
        return created;
      },
    },
    {
      method: "PATCH",
      path: "/admin/accountants/1",
      response: async (body: unknown) => {
        if (update?.gate) await update.gate;
        if (update?.error) return responseError(update.error);
        const name = (body as { name: string }).name;
        accountants = accountants.map((accountant) =>
          accountant.id === 1 ? { ...accountant, name } : accountant,
        );
        return accountants.find((accountant) => accountant.id === 1);
      },
    },
    {
      method: "DELETE",
      path: "/admin/accountants/1",
      response: async () => {
        if (archive?.gate) await archive.gate;
        if (archive?.error) return responseError(archive.error);
        // Архивирование меняет только доступность записи, не сохранённые лиды.
        accountants = accountants.map((accountant) =>
          accountant.id === 1 ? { ...accountant, is_active: false } : accountant,
        );
        return null;
      },
    },
  ]);
}

for (const view of UI_VIEWS) {
  describe(`Бухгалтеры — вид «${view}»`, () => {
    it("показывает состояние загрузки до ответа настоящего HTTP-клиента", async () => {
      let release!: () => void;
      const pendingResponse = new Promise<void>((resolve) => {
        release = resolve;
      });
      server = startFakeApi([
        authRoute(),
        {
          path: "/admin/accountants",
          response: async () => {
            await pendingResponse;
            return INITIAL_ACCOUNTANTS;
          },
        },
      ]);
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });

      await expectUiView(view);
      await waitFor(() => expect(server?.called("GET", "/admin/accountants")).toBe(true));
      expect(screen.getByText("Загрузка бухгалтеров…")).toBeVisible();
      expect(screen.queryByText("Справочник пуст")).not.toBeInTheDocument();

      await act(async () => release());
      expect(await screen.findByText("Пухова Елена Витальевна")).toBeVisible();
      expect(screen.queryByText("Загрузка бухгалтеров…")).not.toBeInTheDocument();
    });

    it(
      view === "new"
        ? "не показывает пустой справочник после ошибки запроса"
        : "сохраняет пустое состояние legacy при ошибке запроса",
      async () => {
        server = startFakeApi([
          authRoute(),
          {
            path: "/admin/accountants",
            status: 503,
            response: { detail: "Сервис справочника временно недоступен" },
          },
        ]);
        renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });

        await expectUiView(view);
        expect(await screen.findByRole("alert")).toHaveTextContent(
          "Не удалось загрузить справочник бухгалтеров.",
        );
        if (view === "new") {
          expect(screen.queryByText("Справочник пуст")).not.toBeInTheDocument();
        } else {
          expect(await screen.findByText("Справочник пуст")).toBeVisible();
        }
      },
    );

    it("показывает пустой справочник после успешного пустого ответа", async () => {
      server = startFakeApi([authRoute(), { path: "/admin/accountants", response: [] }]);
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });

      await expectUiView(view);
      expect(await screen.findByText("Справочник пуст")).toBeVisible();
      expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    });

    it("добавляет бухгалтера, нормализуя пробелы, и редактирует его ФИО", async () => {
      startAccountantApi();
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });

      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      await user.click(screen.getByRole("button", { name: "Добавить бухгалтера" }));
      const addDialog = screen.getByRole("dialog", { name: "Добавление бухгалтера" });
      const addNameInput = within(addDialog).getByLabelText("ФИО");
      const addButton = within(addDialog).getByRole("button", { name: "Добавить" });
      expect(addButton).toBeDisabled();
      await user.type(addNameInput, "   ");
      expect(addButton).toBeDisabled();
      expect(server?.called("POST", "/admin/accountants")).toBe(false);
      await user.clear(addNameInput);
      await user.type(addNameInput, "  Марина    Юрьевна  ");
      await user.click(addButton);

      await waitFor(() => expect(server?.called("POST", "/admin/accountants")).toBe(true));
      const createCall = server?.calls.find(
        (call) => call.method === "POST" && call.url.endsWith("/admin/accountants"),
      );
      expect(createCall?.body).toEqual({ name: "Марина Юрьевна" });
      expect(await screen.findByText("Марина Юрьевна")).toBeVisible();

      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));
      const editDialog = screen.getByRole("dialog", { name: "Изменение ФИО бухгалтера" });
      const nameInput = within(editDialog).getByLabelText("ФИО");
      await user.clear(nameInput);
      await user.type(nameInput, "Пухова Елена Николаевна");
      await user.click(within(editDialog).getByRole("button", { name: "Сохранить" }));

      await waitFor(() => expect(server?.called("PATCH", "/admin/accountants/1")).toBe(true));
      expect(await screen.findByText("Пухова Елена Николаевна")).toBeVisible();
      const patchCall = server?.calls.find(
        (call) => call.method === "PATCH" && call.url.endsWith("/admin/accountants/1"),
      );
      expect(patchCall?.body).toEqual({ name: "Пухова Елена Николаевна" });
      expect(patchCall?.body).not.toHaveProperty("is_active");
    });

    it("после ошибки создания сохраняет черновик, нормализует POST и отменяется без повтора", async () => {
      startAccountantApi({
        create: {
          error: { status: 409, detail: "Бухгалтер с таким ФИО уже существует" },
        },
      });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      await user.click(screen.getByRole("button", { name: "Добавить бухгалтера" }));

      const dialog = screen.getByRole("dialog", { name: "Добавление бухгалтера" });
      const nameInput = within(dialog).getByLabelText("ФИО");
      await user.type(nameInput, "  Дубль    ФИО  ");
      await user.click(within(dialog).getByRole("button", { name: "Добавить" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Бухгалтер с таким ФИО уже существует",
      );
      expect(nameInput).toHaveValue("  Дубль    ФИО  ");
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);
      expect(server?.calls.find((call) => call.method === "POST")?.body).toEqual({
        name: "Дубль ФИО",
      });

      await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
      expect(
        screen.queryByRole("dialog", { name: "Добавление бухгалтера" }),
      ).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);
    });

    it("после ошибки редактирования сохраняет ввод, а отмена не делает второй PATCH", async () => {
      startAccountantApi({
        update: { error: { status: 503, detail: "Справочник временно недоступен" } },
      });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));

      const dialog = screen.getByRole("dialog", { name: "Изменение ФИО бухгалтера" });
      const nameInput = within(dialog).getByLabelText("ФИО");
      await user.clear(nameInput);
      await user.type(nameInput, "Новое ФИО из черновика");
      await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Справочник временно недоступен",
      );
      expect(nameInput).toHaveValue("Новое ФИО из черновика");
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
      expect(server?.calls.find((call) => call.method === "PATCH")?.body).toEqual({
        name: "Новое ФИО из черновика",
      });

      await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
      expect(
        screen.queryByRole("dialog", { name: "Изменение ФИО бухгалтера" }),
      ).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    });

    it("блокирует повторный POST создания до ответа сервера", async () => {
      const response = deferred();
      startAccountantApi({ create: { gate: response.promise } });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      await user.click(screen.getByRole("button", { name: "Добавить бухгалтера" }));

      const dialog = screen.getByRole("dialog", { name: "Добавление бухгалтера" });
      await user.type(within(dialog).getByLabelText("ФИО"), "Ожидающий бухгалтер");
      await user.click(within(dialog).getByRole("button", { name: "Добавить" }));
      await waitFor(() => expect(server?.called("POST", "/admin/accountants")).toBe(true));

      const pendingButton = within(dialog).getByRole("button", { name: "Сохранение…" });
      expect(pendingButton).toBeDisabled();
      await user.click(pendingButton);
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);

      await act(async () => response.resolve());
      expect(await screen.findByText("Ожидающий бухгалтер")).toBeVisible();
      expect(
        screen.queryByRole("dialog", { name: "Добавление бухгалтера" }),
      ).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "POST")).toHaveLength(1);
    });

    it("блокирует повторный PATCH редактирования до ответа сервера", async () => {
      const response = deferred();
      startAccountantApi({ update: { gate: response.promise } });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Изменить" }));

      const dialog = screen.getByRole("dialog", { name: "Изменение ФИО бухгалтера" });
      const nameInput = within(dialog).getByLabelText("ФИО");
      await user.clear(nameInput);
      await user.type(nameInput, "Ожидающее изменение");
      await user.click(within(dialog).getByRole("button", { name: "Сохранить" }));
      await waitFor(() => expect(server?.called("PATCH", "/admin/accountants/1")).toBe(true));

      const pendingButton = within(dialog).getByRole("button", { name: "Сохранение…" });
      expect(pendingButton).toBeDisabled();
      await user.click(pendingButton);
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);

      await act(async () => response.resolve());
      expect(await screen.findByText("Ожидающее изменение")).toBeVisible();
      expect(
        screen.queryByRole("dialog", { name: "Изменение ФИО бухгалтера" }),
      ).not.toBeInTheDocument();
      expect(server?.calls.filter((call) => call.method === "PATCH")).toHaveLength(1);
    });

    it("сохраняет ошибку архивации в открытом окне и не повторяет pending DELETE", async () => {
      const response = deferred();
      startAccountantApi({
        archive: {
          gate: response.promise,
          error: { status: 503, detail: "Архивирование временно недоступно" },
        },
      });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      await user.click(within(row).getByRole("button", { name: "Удалить" }));

      const dialog = screen.getByRole("dialog", { name: "Удаление бухгалтера" });
      await expect(within(dialog).getByText(/останется в карточках/)).toBeVisible();
      const confirm = within(dialog).getByRole("button", { name: "Удалить" });
      await user.click(confirm);
      await waitFor(() => expect(server?.called("DELETE", "/admin/accountants/1")).toBe(true));

      const pendingButton = within(dialog).getByRole("button", { name: "Удаляем…" });
      expect(pendingButton).toBeDisabled();
      await user.click(pendingButton);
      expect(server?.calls.filter((call) => call.method === "DELETE")).toHaveLength(1);
      await act(async () => response.resolve());

      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Архивирование временно недоступно",
      );
      expect(screen.getByRole("dialog", { name: "Удаление бухгалтера" })).toBeVisible();
      expect(within(row).getByText("Активен")).toBeVisible();
    });

    it("сохраняет ошибку восстановления и блокирует повторный pending POST", async () => {
      const response = deferred();
      startAccountantApi({
        initialAccountants: INITIAL_ACCOUNTANTS.map((accountant) =>
          accountant.id === 1 ? { ...accountant, is_active: false } : accountant,
        ),
        restore: {
          gate: response.promise,
          error: { status: 503, detail: "Восстановление временно недоступно" },
        },
      });
      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      const restore = within(row).getByRole("button", { name: "Восстановить" });
      await user.click(restore);
      await waitFor(() =>
        expect(server?.called("POST", "/admin/accountants/1/restore")).toBe(true),
      );

      expect(restore).toBeDisabled();
      await user.click(restore);
      expect(
        server?.calls.filter(
          (call) => call.method === "POST" && call.url.endsWith("/admin/accountants/1/restore"),
        ),
      ).toHaveLength(1);
      await act(async () => response.resolve());

      expect(await screen.findByRole("alert")).toHaveTextContent(
        "Восстановление временно недоступно",
      );
      expect(within(row).getByText("Неактивен")).toBeVisible();
      expect(within(row).getByRole("button", { name: "Восстановить" })).toBeEnabled();
    });

    it("архивирует и восстанавливает, не меняя назначение в уже сохранённом лиде", async () => {
      startAccountantApi();
      const assignmentBefore = await api("/crm/leads/99", { schema: assignmentSchema });
      expect(assignmentBefore).toEqual(HISTORICAL_ASSIGNMENT);

      const user = userEvent.setup();
      renderAdminPage(<AccountantsPage />, { view, route: "/admin/accountants" });
      await expectUiView(view);
      await screen.findByText("Пухова Елена Витальевна");
      const row = screen.getByText("Пухова Елена Витальевна").closest("tr")!;

      await user.click(within(row).getByRole("button", { name: "Удалить" }));
      const dialog = screen.getByRole("dialog", { name: "Удаление бухгалтера" });
      expect(within(dialog).getByText(/останется в карточках/)).toBeVisible();
      await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
      expect(server?.called("DELETE", "/admin/accountants/1")).toBe(false);

      const activeRow = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      await user.click(within(activeRow).getByRole("button", { name: "Удалить" }));
      const confirmDialog = screen.getByRole("dialog", { name: "Удаление бухгалтера" });
      expect(within(confirmDialog).getByText(/исчезнет из новых назначений/)).toBeVisible();
      expect(within(confirmDialog).getByText(/останется в карточках/)).toBeVisible();
      await user.click(within(confirmDialog).getByRole("button", { name: "Удалить" }));

      await waitFor(() => expect(server?.called("DELETE", "/admin/accountants/1")).toBe(true));
      const archivedRow = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      expect(within(archivedRow).getByText("Неактивен")).toBeVisible();
      await user.click(within(archivedRow).getByRole("button", { name: "Восстановить" }));

      await waitFor(() =>
        expect(server?.called("POST", "/admin/accountants/1/restore")).toBe(true),
      );
      const restoredRow = screen.getByText("Пухова Елена Витальевна").closest("tr")!;
      expect(within(restoredRow).getByText("Активен")).toBeVisible();
      const assignmentAfter = await api("/crm/leads/99", { schema: assignmentSchema });
      expect(assignmentAfter).toEqual(assignmentBefore);
      expect(
        server?.calls.some((call) => call.method !== "GET" && call.url.includes("/crm/leads/99")),
      ).toBe(false);
    });
  });
}
