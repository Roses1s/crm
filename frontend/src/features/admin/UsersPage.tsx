import { Pencil, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";

import { UserFormDialog } from "@/features/admin/UserFormDialog";
import { ApiError } from "@/shared/api/client";
import { useDeleteUser, useMe, useUsers } from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import type { User } from "@/shared/types";
import { Button } from "@/shared/ui/button";
import { NewViewBadge, NewViewTable } from "@/shared/ui/new-view-primitives";

const ROLE_ORDER: Record<string, number> = { admin: 0, manager: 1 };
const ROLE_LABEL: Record<string, string> = {
  admin: "Администратор",
  manager: "Менеджер",
};

function fullName(user: { first_name?: string; last_name?: string }): string {
  return `${user.first_name ?? ""} ${user.last_name ?? ""}`.trim();
}

/**
 * Список пользователей и кнопка «Создать». Форма живёт не на странице, а
 * в модальном окне (`UserFormDialog`): один и тот же компонент работает
 * и для создания, и для редактирования — с переданным `user` или без.
 */
/* eslint-disable jsx-a11y/no-noninteractive-tabindex -- the scroll region is intentionally keyboard-operable. */
export function UsersPage() {
  const { data: users = [], isLoading: usersLoading, isError: usersError } = useUsers();
  const { data: currentUser } = useMe();
  const [uiView] = useUiView(currentUser?.id);
  const newView = uiView === "new";
  const remove = useDeleteUser();

  const [dialog, setDialog] = useState<"create" | User | null>(null);
  const [error, setError] = useState("");

  const rows = [...users].sort(
    (a, b) => (ROLE_ORDER[a.role] ?? 9) - (ROLE_ORDER[b.role] ?? 9) || a.id - b.id,
  );

  function describeDeleteError(err: unknown): string {
    if (err instanceof ApiError) return err.message;
    return "Нельзя удалить этого пользователя";
  }

  return (
    <section className="nv-admin-panel">
      <div className="mb-4 flex items-center justify-between nv-admin-panel__heading">
        <div className="min-w-0">
          <h2>Пользователи</h2>
          {newView && <p className="nv-admin-panel__subtitle">Учётные записи и роли сотрудников</p>}
        </div>
        <Button size="sm" onClick={() => setDialog("create")}>
          {newView && <UserPlus aria-hidden="true" className="nv-admin-panel__button-icon" />}
          Создать
        </Button>
      </div>

      {error && (
        <p role="alert" className="mb-3 text-sm text-odoo-danger nv-admin-panel__error">
          {error}
        </p>
      )}
      {newView && usersLoading && (
        <p role="status" className="mb-3 text-sm text-odoo-text-muted nv-admin-panel__query-status">
          Загрузка пользователей…
        </p>
      )}
      {newView && usersError && (
        <p role="alert" className="mb-3 text-sm text-odoo-danger nv-admin-panel__query-error">
          Не удалось загрузить пользователей.
        </p>
      )}

      <div
        className="nv-admin-table-scroll"
        role="region"
        aria-label="Список пользователей"
        tabIndex={0}
        data-admin-table="users"
      >
        <NewViewTable className="w-full text-sm nv-admin-table nv-admin-table--users">
          <thead className="bg-odoo-bg text-xs uppercase text-odoo-text-muted">
            <tr>
              <th className="w-12 p-2 text-left">№</th>
              <th className="p-2 text-left">Email</th>
              <th className="p-2 text-left">ФИО</th>
              <th className="p-2 text-left">Роль</th>
              <th className="p-2 text-left">Активен</th>
              <th className="p-2 text-left">Действия</th>
            </tr>
          </thead>
          <tbody>
            {newView && !usersLoading && !usersError && rows.length === 0 && (
              <tr>
                <td colSpan={6} className="p-4 text-center text-odoo-text-muted">
                  Список пользователей пуст
                </td>
              </tr>
            )}
            {rows.map((user, index) => (
              <tr
                key={user.id}
                className={`h-10 border-b border-odoo-border-light bg-odoo-surface hover:bg-odoo-bg ${!user.is_active ? "nv-admin-table__row--muted" : ""}`}
              >
                <td className="p-2 text-odoo-text-muted nv-admin-table__number">{index + 1}</td>
                <td className="p-2 nv-admin-table__primary">{user.email}</td>
                <td className="p-2">
                  {fullName(user) || <span className="text-odoo-text-light">— не указано —</span>}
                </td>
                <td className="p-2">
                  <NewViewBadge tone={user.role === "admin" ? "info" : "neutral"}>
                    {ROLE_LABEL[user.role] ?? user.role}
                  </NewViewBadge>
                </td>
                <td className="p-2">
                  <NewViewBadge tone={user.is_active ? "success" : "neutral"}>
                    {user.is_active ? "да" : "нет"}
                  </NewViewBadge>
                </td>
                <td className="p-2">
                  <div className="nv-admin-actions">
                    <button
                      type="button"
                      className="mr-2 text-odoo-action hover:underline nv-admin-action"
                      onClick={() => setDialog(user)}
                    >
                      {newView && <Pencil aria-hidden="true" className="nv-admin-action__icon" />}
                      Изменить
                    </button>
                    <button
                      type="button"
                      className="text-odoo-danger hover:underline nv-admin-action nv-admin-action--danger"
                      onClick={() => {
                        if (!window.confirm(`Удалить ${user.email}?`)) return;
                        setError("");
                        remove.mutate(user.id, {
                          onError: (err) => setError(describeDeleteError(err)),
                        });
                      }}
                    >
                      {newView && <Trash2 aria-hidden="true" className="nv-admin-action__icon" />}
                      Удалить
                    </button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </NewViewTable>
      </div>

      {dialog && (
        <UserFormDialog
          user={dialog === "create" ? undefined : dialog}
          onClose={() => setDialog(null)}
        />
      )}
    </section>
  );
}
