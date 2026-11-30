import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { SecurityPage } from "@/features/admin/SecurityPage";
import type { BackupsResponse, LoginAttempt } from "@/shared/api/schemas";
import { uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { authRoute, renderAdminPage, ADMIN_TEST_USER } from "@/test/admin";
import { startFakeApi, type FakeServer } from "@/test/fake-api";

const BACKUP_NAME = "crm-2026-10-05.dump";
const BACKUPS: BackupsResponse = {
  storage: { files: 3, bytes: 4096, free_bytes: 6_500_000_000 },
  results: [{ name: BACKUP_NAME, size: 40_960 }],
  last_backup_at: "2026-10-05T03:00:00+00:00",
  age_hours: 2,
  is_stale: false,
};
const ATTEMPTS: LoginAttempt[] = [
  {
    id: 1,
    username: "unknown@crmdetroid.ru",
    ip_address: "203.0.113.7",
    attempt_time: "2026-10-06T05:00:00+00:00",
    failures: 2,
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
});

async function expectUiView(view: UiView) {
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view));
  expect(window.localStorage.getItem(uiViewStorageKey(ADMIN_TEST_USER.id))).toBe(view);
}

function startSecurityApi({
  initialBackups = BACKUPS,
  attempts = ATTEMPTS,
  runGate,
  failRun = false,
  deleteGate,
  failDelete = false,
}: {
  initialBackups?: BackupsResponse;
  attempts?: LoginAttempt[];
  runGate?: Promise<void>;
  failRun?: boolean;
  deleteGate?: Promise<void>;
  failDelete?: boolean;
} = {}) {
  let backups = structuredClone(initialBackups);
  server = startFakeApi([
    authRoute(),
    { path: "/admin/backups", response: () => backups },
    { path: "/admin/login-attempts", response: attempts },
    {
      method: "POST",
      path: "/admin/backup",
      response: async () => {
        if (runGate) await runGate;
        if (failRun) {
          return new Response(
            JSON.stringify({ detail: "Очередь резервного копирования недоступна" }),
            {
              status: 503,
              headers: { "Content-Type": "application/json" },
            },
          );
        }
        return { task_id: "task-test-1", detail: "Задача поставлена в очередь" };
      },
    },
    {
      method: "DELETE",
      path: `/admin/backups/${BACKUP_NAME}`,
      response: async () => {
        if (deleteGate) await deleteGate;
        if (failDelete) {
          return new Response(JSON.stringify({ detail: "Файловое хранилище недоступно" }), {
            status: 503,
            headers: { "Content-Type": "application/json" },
          });
        }
        backups = {
          ...backups,
          results: backups.results.filter((file) => file.name !== BACKUP_NAME),
          storage: { ...backups.storage, files: Math.max(0, backups.storage.files - 1) },
        };
        return null;
      },
    },
  ]);
  return {
    get backups() {
      return backups;
    },
  };
}

for (const view of UI_VIEWS) {
  describe(`Безопасность — вид «${view}»`, () => {
    it("сохраняет порядок блоков и показывает данные по-настоящему загруженные через хуки", async () => {
      startSecurityApi();
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });

      await expectUiView(view);
      const headings = await screen.findAllByRole("heading", { level: 2 });
      expect(headings.map((heading) => heading.textContent)).toEqual([
        "Вложения",
        "Неудачные попытки входа",
        "Бэкапы",
      ]);
      expect(screen.getByText(BACKUP_NAME)).toBeVisible();
      expect(screen.getByText("unknown@crmdetroid.ru")).toBeVisible();
      expect(server?.called("GET", "/admin/backups")).toBe(true);
      expect(server?.called("GET", "/admin/login-attempts")).toBe(true);
    });

    it("удаляет копию только после подтверждения и обновляет список", async () => {
      const deleteRequest = deferred();
      startSecurityApi({ deleteGate: deleteRequest.promise });
      const user = userEvent.setup();
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });
      await expectUiView(view);
      await screen.findByText(BACKUP_NAME);

      await user.click(screen.getByRole("button", { name: `Удалить ${BACKUP_NAME}` }));
      const dialog = screen.getByRole("dialog", { name: "Удаление резервной копии" });
      expect(within(dialog).getByText("Удалить резервную копию?")).toBeVisible();
      expect(server?.called("DELETE", `/admin/backups/${BACKUP_NAME}`)).toBe(false);

      await user.click(within(dialog).getByRole("button", { name: "Отмена" }));
      expect(
        screen.queryByRole("dialog", { name: "Удаление резервной копии" }),
      ).not.toBeInTheDocument();
      expect(server?.called("DELETE", `/admin/backups/${BACKUP_NAME}`)).toBe(false);

      await user.click(screen.getByRole("button", { name: `Удалить ${BACKUP_NAME}` }));
      const confirmDialog = screen.getByRole("dialog", { name: "Удаление резервной копии" });
      await user.click(within(confirmDialog).getByRole("button", { name: "Удалить" }));
      await waitFor(() =>
        expect(server?.called("DELETE", `/admin/backups/${BACKUP_NAME}`)).toBe(true),
      );
      expect(within(confirmDialog).getByRole("button", { name: "Удаляем…" })).toBeDisabled();

      await act(async () => deleteRequest.resolve());
      await waitFor(() =>
        expect(
          screen.queryByRole("button", { name: `Удалить ${BACKUP_NAME}` }),
        ).not.toBeInTheDocument(),
      );
      expect(
        screen.queryByRole("dialog", { name: "Удаление резервной копии" }),
      ).not.toBeInTheDocument();
      const deleteCall = server?.calls.find(
        (call) => call.method === "DELETE" && call.url.endsWith(`/admin/backups/${BACKUP_NAME}`),
      );
      expect(deleteCall?.body).toBeUndefined();
    });
  });
}

describe("Безопасность — предупреждения и состояния запросов", () => {
  for (const view of UI_VIEWS) {
    it(`предупреждает при отсутствии и устаревании копии в виде «${view}»`, async () => {
      const noBackups: BackupsResponse = {
        storage: { files: 0, bytes: 0, free_bytes: 0 },
        results: [],
        last_backup_at: null,
        age_hours: null,
        is_stale: true,
      };
      startSecurityApi({ initialBackups: noBackups, attempts: [] });
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });

      await expectUiView(view);
      expect(
        await screen.findByText("Резервных копий нет. Проверьте, работает ли celery."),
      ).toBeVisible();
      expect(screen.getByText("Файлов нет")).toBeVisible();
      expect(screen.getByText("Неудачных попыток не было")).toBeVisible();
    });

    it(`показывает возраст устаревшей копии в виде «${view}»`, async () => {
      const staleBackups: BackupsResponse = {
        ...BACKUPS,
        age_hours: 51,
        is_stale: true,
      };
      startSecurityApi({ initialBackups: staleBackups });
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });

      await expectUiView(view);
      expect(await screen.findByText(/Последней копии уже 2 дн\./)).toBeVisible();
    });
  }

  it("показывает реальные ошибки чтения и блокирует повторный запуск, пока запрос pending", async () => {
    const runRequest = deferred();
    server = startFakeApi([
      authRoute(),
      {
        path: "/admin/backups",
        status: 503,
        response: { detail: "Не удалось прочитать файловое хранилище" },
      },
      {
        path: "/admin/login-attempts",
        status: 502,
        response: { detail: "Журнал временно недоступен" },
      },
      {
        method: "POST",
        path: "/admin/backup",
        response: async () => {
          await runRequest.promise;
          return new Response(
            JSON.stringify({ detail: "Очередь резервного копирования недоступна" }),
            {
              status: 503,
              headers: { "Content-Type": "application/json" },
            },
          );
        },
      },
    ]);
    const user = userEvent.setup();
    renderAdminPage(<SecurityPage />, { view: "new", route: "/admin/security" });
    await expectUiView("new");

    expect(await screen.findByText("Не удалось загрузить сводку вложений.")).toBeVisible();
    expect(screen.getByText("Не удалось загрузить резервные копии.")).toBeVisible();
    expect(screen.getByText("Не удалось загрузить попытки входа.")).toBeVisible();

    const runButton = screen.getByRole("button", { name: "Запустить бэкап" });
    await user.click(runButton);
    await waitFor(() => expect(screen.getByRole("button", { name: "Запуск…" })).toBeDisabled());
    await act(async () => runRequest.resolve());
    expect(await screen.findByText("Очередь резервного копирования недоступна")).toBeVisible();
    expect(server?.called("POST", "/admin/backup")).toBe(true);
  });

  it("показывает ошибку удаления, не закрывая окно подтверждения", async () => {
    startSecurityApi({ failDelete: true });
    const user = userEvent.setup();
    renderAdminPage(<SecurityPage />, { view: "new", route: "/admin/security" });
    await expectUiView("new");
    await screen.findByText(BACKUP_NAME);
    await user.click(screen.getByRole("button", { name: `Удалить ${BACKUP_NAME}` }));

    const dialog = screen.getByRole("dialog", { name: "Удаление резервной копии" });
    await user.click(within(dialog).getByRole("button", { name: "Удалить" }));
    expect(await within(dialog).findByRole("alert")).toHaveTextContent("Не удалось удалить копию.");
    expect(screen.getByRole("dialog", { name: "Удаление резервной копии" })).toBeVisible();
    expect(server?.called("DELETE", `/admin/backups/${BACKUP_NAME}`)).toBe(true);
  });
});
