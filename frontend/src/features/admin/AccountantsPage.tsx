import { Pencil, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useState } from "react";

import { ApiError } from "@/shared/api/client";
import {
  useAdminAccountants,
  useCreateAccountant,
  useDeleteAccountant,
  useMe,
  useRestoreAccountant,
  useUpdateAccountant,
} from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import type { Accountant } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { Modal } from "@/shared/ui/modal";
import { NewViewBadge, NewViewTable } from "@/shared/ui/new-view-primitives";

const inputClass =
  "nv-input w-full rounded-[4px] border border-odoo-border bg-odoo-surface px-2 py-1.5 text-[13px] text-odoo-text placeholder:text-odoo-text-light outline-none focus:border-odoo-focus";
const labelClass = "nv-field__label mb-1 block text-[12px] font-medium text-odoo-text";

type AccountantDialog = "create" | Accountant | null;

function errorMessage(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  return fallback;
}

/** Управление справочником бухгалтеров; удаление архивирует запись,
 *  чтобы сохранить исторические назначения в карточках лидов. */
/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- the scroll region is intentionally keyboard-operable. */
export function AccountantsPage() {
  const { data: accountants = [], isLoading, isError } = useAdminAccountants();
  const { data: currentUser } = useMe();
  const [uiView] = useUiView(currentUser?.id);
  const newView = uiView === "new";
  const create = useCreateAccountant();
  const update = useUpdateAccountant();
  const remove = useDeleteAccountant();
  const restore = useRestoreAccountant();

  const [dialog, setDialog] = useState<AccountantDialog>(null);
  const [pendingDelete, setPendingDelete] = useState<Accountant | null>(null);
  const [actionError, setActionError] = useState("");

  return (
    <section className="nv-admin-panel">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2 nv-admin-panel__heading">
        <div className="min-w-0">
          <h2>Бухгалтеры</h2>
          {newView && <p className="nv-admin-panel__subtitle">Справочник для новых назначений</p>}
        </div>
        <Button size="sm" onClick={() => setDialog("create")}>
          {newView && <Plus aria-hidden="true" className="nv-admin-panel__button-icon" />}
          Добавить бухгалтера
        </Button>
      </div>

      <p className="mb-3 text-[13px] text-odoo-text-muted nv-admin-panel__note">
        Неактивные ФИО нельзя назначать в новых карточках. Удаление не меняет уже сохранённые лиды.
      </p>

      {actionError && (
        <p role="alert" className="mb-3 text-sm text-odoo-danger nv-admin-panel__error">
          {actionError}
        </p>
      )}
      {isError && (
        <p role="alert" className="mb-3 text-sm text-odoo-danger nv-admin-panel__error">
          Не удалось загрузить справочник бухгалтеров.
        </p>
      )}

      <div
        className="nv-admin-table-scroll"
        role="region"
        aria-label="Справочник бухгалтеров"
        tabIndex={0}
        data-admin-table="accountants"
      >
        <NewViewTable className="w-full text-sm nv-admin-table nv-admin-table--accountants">
          <thead className="bg-odoo-bg text-xs uppercase text-odoo-text-muted">
            <tr>
              <th className="w-12 p-2 text-left">№</th>
              <th className="p-2 text-left">ФИО</th>
              <th className="w-28 p-2 text-left">Статус</th>
              <th className="w-48 p-2 text-left">Действия</th>
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={4} className="p-4 text-center text-odoo-text-muted">
                  Загрузка бухгалтеров…
                </td>
              </tr>
            )}
            {!isLoading && (!newView || !isError) && accountants.length === 0 && (
              <tr>
                <td colSpan={4} className="p-4 text-center text-odoo-text-muted">
                  Справочник пуст
                </td>
              </tr>
            )}
            {accountants.map((accountant, index) => (
              <tr
                key={accountant.id}
                className={`h-10 border-b border-odoo-border-light bg-odoo-surface hover:bg-odoo-bg ${accountant.is_active ? "" : "text-odoo-text-muted nv-admin-table__row--muted"}`}
              >
                <td className="p-2 nv-admin-table__number">{index + 1}</td>
                <td className="p-2 nv-admin-table__primary">{accountant.name}</td>
                <td className="p-2">
                  <NewViewBadge tone={accountant.is_active ? "success" : "neutral"}>
                    {accountant.is_active ? "Активен" : "Неактивен"}
                  </NewViewBadge>
                </td>
                <td className="p-2">
                  <div className="nv-admin-actions">
                    <button
                      type="button"
                      className="mr-3 text-odoo-action hover:underline nv-admin-action"
                      onClick={() => {
                        setActionError("");
                        setDialog(accountant);
                      }}
                    >
                      {newView && <Pencil aria-hidden="true" className="nv-admin-action__icon" />}
                      Изменить
                    </button>
                    {accountant.is_active ? (
                      <button
                        type="button"
                        className="text-odoo-danger hover:underline nv-admin-action nv-admin-action--danger"
                        onClick={() => {
                          setActionError("");
                          setPendingDelete(accountant);
                        }}
                      >
                        {newView && <Trash2 aria-hidden="true" className="nv-admin-action__icon" />}
                        Удалить
                      </button>
                    ) : (
                      <button
                        type="button"
                        disabled={restore.isPending}
                        className="text-odoo-action hover:underline disabled:opacity-50 nv-admin-action"
                        onClick={() => {
                          setActionError("");
                          restore.mutate(accountant.id, {
                            onError: (error) =>
                              setActionError(
                                errorMessage(error, "Не удалось восстановить бухгалтера"),
                              ),
                          });
                        }}
                      >
                        {newView && (
                          <RotateCcw aria-hidden="true" className="nv-admin-action__icon" />
                        )}
                        Восстановить
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </NewViewTable>
      </div>

      {dialog && (
        <AccountantFormDialog
          accountant={dialog === "create" ? undefined : dialog}
          onClose={() => setDialog(null)}
          onSave={(name, onError) => {
            setActionError("");
            if (dialog === "create") {
              create.mutate(
                { name },
                {
                  onSuccess: () => setDialog(null),
                  onError,
                },
              );
            } else {
              update.mutate(
                { id: dialog.id, name },
                {
                  onSuccess: () => setDialog(null),
                  onError,
                },
              );
            }
          }}
          pending={create.isPending || update.isPending}
        />
      )}

      {pendingDelete && (
        <Modal label="Удаление бухгалтера" onClose={() => setPendingDelete(null)}>
          <h3 className="text-[15px] font-semibold text-odoo-text nv-admin-dialog__title">
            Удалить бухгалтера?
          </h3>
          <p className="mt-2 text-[13px] leading-relaxed text-odoo-text-muted nv-admin-dialog__copy">
            «{pendingDelete.name}» исчезнет из новых назначений, но останется в карточках, где уже
            выбран. Запись можно будет восстановить.
          </p>
          {remove.isError && (
            <p role="alert" className="mt-3 text-[13px] text-odoo-danger nv-admin-form__error">
              {errorMessage(remove.error, "Не удалось удалить бухгалтера")}
            </p>
          )}
          <div className="mt-4 flex justify-end gap-2 nv-admin-dialog__actions">
            <Button
              type="button"
              size="sm"
              variant="secondary"
              onClick={() => setPendingDelete(null)}
            >
              Отмена
            </Button>
            <Button
              type="button"
              size="sm"
              variant="danger"
              state={remove.isPending ? "pending" : "idle"}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(pendingDelete.id, {
                  onSuccess: () => setPendingDelete(null),
                })
              }
            >
              {remove.isPending ? "Удаляем…" : "Удалить"}
            </Button>
          </div>
        </Modal>
      )}
    </section>
  );
}

function AccountantFormDialog({
  accountant,
  onClose,
  onSave,
  pending,
}: {
  accountant?: Accountant;
  onClose: () => void;
  onSave: (name: string, onError: (error: unknown) => void) => void;
  pending: boolean;
}) {
  const [name, setName] = useState(accountant?.name ?? "");
  const [error, setError] = useState("");

  function submit() {
    const normalizedName = name.trim().replace(/\s+/g, " ");
    if (!normalizedName) {
      setError("Укажите ФИО бухгалтера");
      return;
    }
    setError("");
    onSave(normalizedName, (err) => setError(errorMessage(err, "Не удалось сохранить ФИО")));
  }

  return (
    <Modal
      label={accountant ? "Изменение ФИО бухгалтера" : "Добавление бухгалтера"}
      onClose={onClose}
    >
      <form
        className="nv-admin-form"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <h3 className="text-[15px] font-semibold text-odoo-text nv-admin-dialog__title">
          {accountant ? "Изменить ФИО" : "Новый бухгалтер"}
        </h3>
        <label className="mt-3 block">
          <span className={labelClass}>ФИО</span>
          <input
            required
            maxLength={255}
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="Иванова Мария Петровна"
          />
        </label>
        {error && (
          <p role="alert" className="mt-3 text-[13px] text-odoo-danger nv-admin-form__error">
            {error}
          </p>
        )}
        <div className="mt-4 flex justify-end gap-2 nv-admin-dialog__actions">
          <Button type="button" size="sm" variant="secondary" onClick={onClose}>
            Отмена
          </Button>
          <Button
            type="submit"
            size="sm"
            state={pending ? "pending" : "idle"}
            disabled={pending || !name.trim()}
          >
            {pending ? "Сохранение…" : accountant ? "Сохранить" : "Добавить"}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
