import { Database, Trash2 } from "lucide-react";
import { useState } from "react";

import { ApiError } from "@/shared/api/client";
import {
  useBackups,
  useDeleteBackup,
  useLoginAttempts,
  useMe,
  useRunBackup,
} from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { formatSize } from "@/shared/ui/file-preview-utils";
import { NewViewTable } from "@/shared/ui/new-view-primitives";

function staleMessage(ageHours: number | null): string {
  if (ageHours === null) return "Резервных копий нет. Проверьте, работает ли celery.";
  const days = Math.floor(ageHours / 24);
  const age = days >= 1 ? `${days} дн.` : `${Math.round(ageHours)} ч.`;
  return `Последней копии уже ${age}. Похоже, ночная задача не отрабатывает — проверьте celery.`;
}

function errorMessage(error: unknown, fallback: string): string {
  return error instanceof ApiError ? error.message : fallback;
}

/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- the scroll region is intentionally keyboard-operable. */
export function SecurityPage() {
  const { data: backups, isLoading: backupsLoading, isError: backupsError } = useBackups();
  const {
    data: attempts = [],
    isLoading: attemptsLoading,
    isError: attemptsError,
  } = useLoginAttempts();
  const { data: currentUser } = useMe();
  const [uiView] = useUiView(currentUser?.id);
  const newView = uiView === "new";
  const run = useRunBackup();
  const del = useDeleteBackup();
  // Имя копии, которую администратор собирается удалить: пока оно задано,
  // показываем окно подтверждения — удаление копии безвозвратное.
  const [pendingDelete, setPendingDelete] = useState<string | null>(null);

  const files = backups?.results ?? [];

  // Порядок блоков задан просьбой владельца: сначала то, что смотрят
  // чаще (вложения и попытки входа), резервные копии — внизу.
  return (
    <section className="space-y-8 nv-admin-security">
      <div className="nv-admin-security__section">
        <h2 className="mb-3 nv-admin-security__title">Вложения</h2>
        <div className="grid grid-cols-1 gap-3 text-sm md:grid-cols-3 nv-admin-storage">
          <div className="rounded-md border border-odoo-border-light bg-odoo-surface p-3 nv-admin-storage__item">
            <div className="text-xs uppercase text-odoo-text-muted">Файлов</div>
            <div className="mt-1 text-lg font-semibold nv-admin-storage__value">
              {backups?.storage.files ?? "—"}
            </div>
          </div>
          <div className="rounded-md border border-odoo-border-light bg-odoo-surface p-3 nv-admin-storage__item">
            <div className="text-xs uppercase text-odoo-text-muted">Занято</div>
            <div className="mt-1 text-lg font-semibold nv-admin-storage__value">
              {backups ? formatSize(backups.storage.bytes) : "—"}
            </div>
          </div>
          <div className="rounded-md border border-odoo-border-light bg-odoo-surface p-3 nv-admin-storage__item">
            <div className="text-xs uppercase text-odoo-text-muted">Свободно на диске</div>
            <div className="mt-1 text-lg font-semibold nv-admin-storage__value">
              {backups ? formatSize(backups.storage.free_bytes) : "—"}
            </div>
          </div>
        </div>
        <p className="mt-2 text-[12px] text-odoo-text-muted nv-admin-security__note">
          Файлы хранятся в томе на сервере и архивируются отдельной задачей по воскресеньям — дамп
          базы их не содержит.
        </p>
        {newView && backupsLoading && (
          <p role="status" className="nv-admin-security__query-status">
            Загрузка сводки вложений…
          </p>
        )}
        {newView && backupsError && (
          <p role="alert" className="nv-admin-security__query-error">
            Не удалось загрузить сводку вложений.
          </p>
        )}
      </div>

      <div className="nv-admin-security__section">
        <h2 className="mb-3 nv-admin-security__title">Неудачные попытки входа</h2>
        {newView && attemptsError && (
          <p role="alert" className="nv-admin-security__query-error">
            Не удалось загрузить попытки входа.
          </p>
        )}
        <div
          className="nv-admin-table-scroll"
          role="region"
          aria-label="Неудачные попытки входа"
          tabIndex={0}
          data-admin-table="attempts"
        >
          <NewViewTable className="w-full text-sm nv-admin-table nv-admin-table--attempts">
            <thead className="bg-odoo-bg text-xs uppercase text-odoo-text-muted">
              <tr>
                <th className="p-2 text-left">Пользователь</th>
                <th className="p-2 text-left">IP</th>
                <th className="p-2 text-left">Последняя попытка</th>
                <th className="p-2 text-left">Неудач</th>
              </tr>
            </thead>
            <tbody>
              {newView && attemptsLoading && (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-odoo-text-muted">
                    Загрузка попыток входа…
                  </td>
                </tr>
              )}
              {attempts.length === 0 && (!newView || (!attemptsLoading && !attemptsError)) && (
                <tr>
                  <td colSpan={4} className="p-4 text-center text-odoo-text-muted">
                    Неудачных попыток не было
                  </td>
                </tr>
              )}
              {attempts.map((attempt) => (
                <tr key={attempt.id} className="border-b border-odoo-border-light">
                  <td className="p-2 nv-admin-table__primary">{attempt.username}</td>
                  <td className="p-2 nv-admin-table__mono">{attempt.ip_address}</td>
                  <td className="p-2 nv-admin-table__mono">
                    {attempt.attempt_time.slice(0, 19).replace("T", " ")}
                  </td>
                  <td className="p-2">{attempt.failures}</td>
                </tr>
              ))}
            </tbody>
          </NewViewTable>
        </div>
      </div>

      <div className="nv-admin-security__section">
        <div className="mb-3 flex items-center justify-between nv-admin-security__heading">
          <div>
            <h2>Бэкапы</h2>
            {newView && (
              <p className="nv-admin-panel__subtitle">Состояние и журнал резервных копий</p>
            )}
          </div>
          <Button
            size="sm"
            state={run.isPending ? "pending" : "idle"}
            onClick={() => run.mutate()}
            disabled={run.isPending}
          >
            {newView && <Database aria-hidden="true" className="nv-admin-panel__button-icon" />}
            {run.isPending ? "Запуск…" : "Запустить бэкап"}
          </Button>
        </div>

        {run.isSuccess && (
          <p className="mb-3 text-sm text-odoo-text-muted nv-admin-security__success">
            Задача поставлена в очередь — файл появится через несколько секунд.
          </p>
        )}
        {newView && run.isError && (
          <p role="alert" className="nv-admin-security__query-error">
            {errorMessage(run.error, "Не удалось запустить резервное копирование.")}
          </p>
        )}
        {backups?.is_stale && (
          <p
            role="alert"
            className="mb-3 rounded-[4px] border border-odoo-danger/40 bg-odoo-danger/10 px-3 py-2 text-sm text-odoo-danger nv-admin-security__stale"
          >
            {staleMessage(backups.age_hours)}
          </p>
        )}

        <ul className="text-sm nv-admin-backup-list">
          {files.map((file) => (
            <li
              key={file.name}
              className="flex items-center justify-between gap-2 border-b border-odoo-border-light py-1.5 nv-admin-backup-item"
            >
              <span className="min-w-0 truncate nv-admin-backup-item__name">
                {file.name}{" "}
                <span className="text-odoo-text-muted">({Math.round(file.size / 1024)} КБ)</span>
              </span>
              <button
                type="button"
                aria-label={`Удалить ${file.name}`}
                onClick={() => setPendingDelete(file.name)}
                className="shrink-0 rounded-[4px] p-1 text-odoo-text-muted transition-colors hover:bg-odoo-danger/10 hover:text-odoo-danger nv-admin-icon-button"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </li>
          ))}
          {files.length === 0 && (!newView || (!backupsLoading && !backupsError)) && (
            <li className="text-odoo-text-muted nv-admin-backup-list__empty">Файлов нет</li>
          )}
        </ul>
        {newView && backupsLoading && (
          <p role="status" className="nv-admin-security__query-status">
            Загрузка резервных копий…
          </p>
        )}
        {newView && backupsError && (
          <p role="alert" className="nv-admin-security__query-error">
            Не удалось загрузить резервные копии.
          </p>
        )}
      </div>

      {pendingDelete && (
        <Modal label="Удаление резервной копии" onClose={() => setPendingDelete(null)}>
          <div>
            <h3 className="text-[15px] font-semibold text-odoo-text nv-admin-dialog__title">
              Удалить резервную копию?
            </h3>
            <p className="mt-2 text-[13px] leading-relaxed text-odoo-text-muted nv-admin-dialog__copy">
              Файл «{pendingDelete}» будет удалён с сервера безвозвратно. Новые копии ночная задача
              продолжит создавать как обычно.
            </p>
            {del.isError && (
              <p role="alert" className="mt-3 text-[13px] text-odoo-danger nv-admin-form__error">
                Не удалось удалить копию.
              </p>
            )}
            <div className="mt-4 flex justify-end gap-2 nv-admin-dialog__actions">
              <button
                type="button"
                onClick={() => setPendingDelete(null)}
                className="nv-button h-8 rounded-[4px] border border-odoo-border px-3 text-sm text-odoo-text hover:bg-odoo-bg"
                data-nv-variant="secondary"
                data-nv-size="sm"
              >
                Отмена
              </button>
              <button
                type="button"
                disabled={del.isPending}
                onClick={() =>
                  del.mutate(pendingDelete, { onSuccess: () => setPendingDelete(null) })
                }
                className="nv-button h-8 rounded-[4px] bg-odoo-danger px-3 text-sm font-medium text-white transition-opacity hover:opacity-90 disabled:opacity-60"
                data-nv-variant="danger"
                data-nv-size="sm"
                data-nv-state={del.isPending ? "pending" : "idle"}
                aria-busy={del.isPending ? true : undefined}
              >
                {del.isPending ? "Удаляем…" : "Удалить"}
              </button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  );
}
