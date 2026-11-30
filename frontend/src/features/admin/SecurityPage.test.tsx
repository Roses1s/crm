import { act, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { SecurityPage } from "@/features/admin/SecurityPage";
import type { BackupsResponse, LoginAttempt } from "@/shared/api/schemas";
import { uiViewStorageKey, type UiView } from "@/shared/lib/ui-view";
import { authRoute, renderAdminPage, ADMIN_TEST_USER } from "@/test/admin";
import { startFakeApi, type FakeServer } from "@/test/fake-api";

const BACKUP_NAME = "crm-2026-10-05.dump";
const QUEUED_BACKUP_NAME = "crm-2026-10-05-after-queue.dump";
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
  vi.restoreAllMocks();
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
  runCreatesBackup = false,
  deleteGate,
  failDelete = false,
}: {
  initialBackups?: BackupsResponse;
  attempts?: LoginAttempt[];
  runGate?: Promise<void>;
  failRun?: boolean;
  runCreatesBackup?: boolean;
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
      status: 202,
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
        if (runCreatesBackup) {
          backups = {
            ...backups,
            results: [{ name: QUEUED_BACKUP_NAME, size: 41_000 }, ...backups.results],
            storage: { ...backups.storage, files: backups.storage.files + 1 },
          };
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
      expect(screen.queryByText(/Последней копии уже/)).not.toBeInTheDocument();
      expect(screen.getByText("unknown@crmdetroid.ru")).toBeVisible();
      expect(server?.called("GET", "/admin/backups")).toBe(true);
      expect(server?.called("GET", "/admin/login-attempts")).toBe(true);
    });

    it("отправляет настоящий POST, показывает постановку в очередь и обновляет список через 4000 мс", async () => {
      let delayedInvalidation: (() => void) | undefined;
      const originalSetTimeout = globalThis.setTimeout.bind(globalThis);
      vi.spyOn(globalThis, "setTimeout").mockImplementation((callback, delay, ...args) => {
        if (delay === 4000) {
          delayedInvalidation = () => callback(...args);
          return 0 as unknown as ReturnType<typeof setTimeout>;
        }
        return originalSetTimeout(callback, delay, ...args);
      });
      startSecurityApi({ runCreatesBackup: true });
      const user = userEvent.setup();
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });
      await expectUiView(view);
      await screen.findByText(BACKUP_NAME);

      const backupReads = () =>
        server?.calls.filter((call) => call.method === "GET" && call.url.endsWith("/admin/backups"))
          .length ?? 0;
      expect(backupReads()).toBe(1);
      const runButton = screen.getByRole("button", { name: "Запустить бэкап" });
      await user.click(runButton);
      await waitFor(() => expect(server?.called("POST", "/admin/backup")).toBe(true));

      const queuedMessage = await screen.findByText(
        "Задача поставлена в очередь — файл появится через несколько секунд.",
      );
      expect(queuedMessage).toBeVisible();
      expect(server?.calls.find((call) => call.method === "POST")?.body).toBeUndefined();
      expect(screen.getByText(BACKUP_NAME)).toBeVisible();
      expect(screen.queryByText(QUEUED_BACKUP_NAME)).not.toBeInTheDocument();
      expect(backupReads()).toBe(1);

      expect(delayedInvalidation).toBeDefined();
      await act(async () => delayedInvalidation?.());
      await waitFor(() => expect(backupReads()).toBe(2));
      expect(await screen.findByText(QUEUED_BACKUP_NAME)).toBeVisible();
      expect(screen.getByText(/Задача поставлена в очередь/)).toBeVisible();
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

  for (const view of UI_VIEWS) {
    it(`показывает реальные ошибки чтения и блокирует повторный запуск в виде «${view}»`, async () => {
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
          status: 202,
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
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });
      await expectUiView(view);

      if (view === "new") {
        expect(await screen.findByText("Не удалось загрузить сводку вложений.")).toBeVisible();
        expect(screen.getByText("Не удалось загрузить резервные копии.")).toBeVisible();
        expect(screen.getByText("Не удалось загрузить попытки входа.")).toBeVisible();
      } else {
        expect(await screen.findByText("Файлов нет")).toBeVisible();
        expect(screen.getByText("Неудачных попыток не было")).toBeVisible();
        expect(screen.queryByText("Не удалось загрузить резервные копии.")).not.toBeInTheDocument();
      }

      const runButton = screen.getByRole("button", { name: "Запустить бэкап" });
      await user.click(runButton);
      await waitFor(() => expect(screen.getByRole("button", { name: "Запуск…" })).toBeDisabled());
      await act(async () => runRequest.resolve());
      expect(server?.called("POST", "/admin/backup")).toBe(true);
      if (view === "new") {
        expect(await screen.findByText("Очередь резервного копирования недоступна")).toBeVisible();
      } else {
        expect(
          screen.queryByText("Очередь резервного копирования недоступна"),
        ).not.toBeInTheDocument();
      }
    });

    it(`показывает ошибку удаления, не закрывая окно в виде «${view}»`, async () => {
      startSecurityApi({ failDelete: true });
      const user = userEvent.setup();
      renderAdminPage(<SecurityPage />, { view, route: "/admin/security" });
      await expectUiView(view);
      await screen.findByText(BACKUP_NAME);
      await user.click(screen.getByRole("button", { name: `Удалить ${BACKUP_NAME}` }));

      const dialog = screen.getByRole("dialog", { name: "Удаление резервной копии" });
      await user.click(within(dialog).getByRole("button", { name: "Удалить" }));
      expect(await within(dialog).findByRole("alert")).toHaveTextContent(
        "Не удалось удалить копию.",
      );
      expect(screen.getByRole("dialog", { name: "Удаление резервной копии" })).toBeVisible();
      expect(server?.called("DELETE", `/admin/backups/${BACKUP_NAME}`)).toBe(true);
    });
  }
});
