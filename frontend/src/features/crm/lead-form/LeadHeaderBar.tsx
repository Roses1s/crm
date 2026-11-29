import {
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  FileText,
  MoreHorizontal,
  Settings,
} from "lucide-react";

import { ControlPanel } from "@/app/layout/AppShell";
import { FormStatusIndicator } from "@/shared/ui/odoo-form";
import type { Pager } from "@/shared/types";

/**
 * Шапка карточки лида: кнопка «Новый», «хлебные крошки», «Сохранить» и
 * «Отменить», меню «Действия», «Все заявки» и листалка соседних лидов.
 *
 * Собственного состояния и запросов у компонента нет: страница передаёт
 * признак открытого меню готовым (`actionsOpen`) и меняет его через
 * `onActionsOpenChange`. «Что делать» решает страница: компонент только
 * показывает и отдаёт нажатия наружу.
 *
 * Правила видимости перенесены из `LeadFormPage.tsx` дословно (шаг 16Б):
 * - шестерёнка «Действия», «Все заявки» и листалка — только у сохранённой
 *   карточки (`!isNew`); у новой карточки их нет;
 * - пункт «Отметить проигрышем» — только у активного лида, «Удалить лид» —
 *   только администратору и блокируется, пока идёт удаление;
 * - кнопки листалки блокируются, когда соседа нет (`prev_id`/`next_id`);
 * - «Сохранить/Отменить» видны только при несохранённых правках и не в
 *   карточке «только для чтения» (`dirty && !readOnly`).
 *
 * Собственной `<div>`-обёртки нет: компонент возвращает сам `ControlPanel`,
 * который рисует панель управления целиком, — иначе изменилась бы разметка.
 */
export function LeadHeaderBar({
  leadName,
  inn = "",
  variant = "legacy",
  loading = false,
  onNameChange,
  isNew,
  isArchived,
  isAdmin,
  dirty,
  readOnly,
  saving,
  actionsOpen,
  deletePending,
  shipmentsCount,
  pager,
  onNew,
  onSave,
  onDiscard,
  onActionsOpenChange,
  onOpenLose,
  onOpenDelete,
  onPrevLead,
  onNextLead,
}: {
  /** Название лида для шапки; при пустом — «Новый лид». */
  leadName: string;
  /** ИНН записи в заголовке нового варианта. */
  inn?: string;
  /** Новый вариант оформления отдельно от старой панели управления. */
  variant?: "legacy" | "new";
  /** Пока карточка загружается, заголовок нельзя править. */
  loading?: boolean;
  /** Правка заголовка идёт в тот же черновик страницы. */
  onNameChange?: (value: string) => void;
  /** Карточка ещё не сохранена: прячет меню, счётчик заявок и листалку. */
  isNew: boolean;
  /** Лид проигран: пункт «Отметить проигрышем» не показывается. */
  isArchived: boolean;
  /** Пользователь — администратор: ему виден пункт «Удалить лид». */
  isAdmin: boolean;
  /** В форме есть несохранённые правки. */
  dirty: boolean;
  /** Карточка открыта только для чтения (проиграна или конфликт версий). */
  readOnly: boolean;
  /** Идёт сохранение: кнопки «Сохранить/Отменить» заблокированы. */
  saving: boolean;
  /** Меню «Действия» открыто; признак живёт на странице. */
  actionsOpen: boolean;
  /** Выполняется удаление лида: пункт меню заблокирован. */
  deletePending: boolean;
  /** Количество заявок лида: число в блоке «Все заявки». */
  shipmentsCount: number;
  /** Данные листалки соседних лидов; `null` — ещё не загружены. */
  pager: Pager | null;
  /** Нажатие на «Новый». */
  onNew: () => void;
  /** Нажатие на «Сохранить». */
  onSave: () => void;
  /** Нажатие на «Отменить». */
  onDiscard: () => void;
  /** Открыть (true) или закрыть (false) меню «Действия». */
  onActionsOpenChange: (open: boolean) => void;
  /** Выбран пункт «Отметить проигрышем». */
  onOpenLose: () => void;
  /** Выбран пункт «Удалить лид». */
  onOpenDelete: () => void;
  /** Переход на предыдущий лид. */
  onPrevLead: () => void;
  /** Переход на следующий лид. */
  onNextLead: () => void;
}) {
  if (variant === "new") {
    return (
      <>
        <ControlPanel
          onNew={() => onNew()}
          crumbs={[{ label: "Лиды", to: "/crm" }, { label: "Карточка лида" }]}
        />
        <section className="crm-lead-record-header" aria-label="Карточка лида">
          <div className="crm-lead-record-header__identity">
            <span className="crm-lead-record-header__logo" aria-hidden="true">
              <Building2 size={21} strokeWidth={1.8} />
            </span>
            <div className="crm-lead-record-header__title-group">
              <h1 className="crm-lead-record-header__title">
                <input
                  type="text"
                  aria-label="Название лида"
                  autoComplete="off"
                  placeholder="Название компании"
                  value={leadName}
                  disabled={readOnly || loading}
                  onChange={(event) => onNameChange?.(event.target.value)}
                />
              </h1>
              <div className="crm-lead-record-header__meta">
                <span>ИНН {inn || "—"}</span>
                {isArchived && <span className="crm-lead-record-header__lost">Проигран</span>}
              </div>
            </div>
          </div>

          <div className="crm-lead-record-header__actions">
            <div className="crm-lead-record-header__save">
              {saving ? (
                <span className="crm-lead-record-header__save-state is-saving" role="status">
                  Сохранение…
                </span>
              ) : readOnly ? (
                <span className="crm-lead-record-header__save-state" role="status">
                  {isArchived ? "Только чтение" : "Конфликт — только чтение"}
                </span>
              ) : dirty ? (
                <>
                  <span className="crm-lead-record-header__save-state" role="status">
                    Не сохранено
                  </span>
                  <button
                    type="button"
                    className="crm-lead-record-header__button"
                    disabled={saving}
                    onClick={() => onDiscard()}
                  >
                    Отменить
                  </button>
                  <button
                    type="button"
                    className="crm-lead-record-header__button is-primary"
                    disabled={saving}
                    onClick={() => onSave()}
                  >
                    Сохранить
                  </button>
                </>
              ) : (
                <span className="crm-lead-record-header__save-state is-saved" role="status">
                  <Check size={14} strokeWidth={2.2} aria-hidden="true" />
                  {isNew ? "Новая карточка" : "Сохранено"}
                </span>
              )}
            </div>

            {!isNew && (
              <>
                <span className="crm-lead-record-header__menu">
                  <button
                    type="button"
                    className="crm-lead-record-header__button"
                    aria-label="Действия"
                    aria-expanded={actionsOpen}
                    onClick={() => onActionsOpenChange(!actionsOpen)}
                  >
                    <MoreHorizontal size={17} aria-hidden="true" />
                    <span>Действия</span>
                  </button>
                  {actionsOpen && (
                    <>
                      <button
                        type="button"
                        className="crm-lead-record-header__scrim"
                        aria-label="Закрыть"
                        onClick={() => onActionsOpenChange(false)}
                      />
                      <div className="crm-lead-record-header__menu-list">
                        {!isArchived && (
                          <button type="button" onClick={() => onOpenLose()}>
                            Отметить проигрышем
                          </button>
                        )}
                        {isAdmin && (
                          <button
                            type="button"
                            disabled={deletePending}
                            className="is-danger"
                            onClick={() => onOpenDelete()}
                          >
                            Удалить лид
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </span>
                <span className="crm-lead-record-header__shipments">
                  <FileText size={15} aria-hidden="true" />
                  <span>Заявки</span>
                  <b>{shipmentsCount}</b>
                </span>
                {pager && (
                  <div
                    className="crm-lead-record-header__pager"
                    role="group"
                    aria-label="Соседние лиды"
                  >
                    <span>
                      {pager.position} из {pager.total}
                    </span>
                    <button
                      type="button"
                      aria-label="Предыдущий лид"
                      disabled={!pager.prev_id}
                      onClick={() => onPrevLead()}
                    >
                      <ChevronLeft size={16} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      aria-label="Следующий лид"
                      disabled={!pager.next_id}
                      onClick={() => onNextLead()}
                    >
                      <ChevronRight size={16} aria-hidden="true" />
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </section>
      </>
    );
  }

  return (
    <ControlPanel
      onNew={() => onNew()}
      crumbs={[{ label: "Лиды", to: "/crm" }, { label: leadName || "Новый лид" }]}
      status={
        <FormStatusIndicator
          dirty={dirty && !readOnly}
          saving={saving}
          onSave={() => onSave()}
          onDiscard={() => onDiscard()}
        />
      }
      cog={
        !isNew ? (
          <span className="relative inline-flex">
            <button
              type="button"
              aria-label="Действия"
              title="Действия"
              className="inline-flex h-6 w-6 items-center justify-center rounded-sm text-odoo-text-muted transition-colors hover:bg-odoo-bg hover:text-odoo-text"
              onClick={() => onActionsOpenChange(!actionsOpen)}
            >
              <Settings className="h-4 w-4" />
            </button>
            {actionsOpen && (
              <>
                <button
                  type="button"
                  className="fixed inset-0 z-10"
                  aria-label="Закрыть"
                  onClick={() => onActionsOpenChange(false)}
                />
                <div className="absolute left-0 top-6 z-50 min-w-[180px] rounded-[3px] border border-odoo-border bg-odoo-surface py-1 shadow-lg">
                  {!isArchived && (
                    <button
                      type="button"
                      className="block w-full px-3 py-1.5 text-left text-[13px] text-odoo-text hover:bg-odoo-bg disabled:opacity-60"
                      onClick={() => onOpenLose()}
                    >
                      Отметить проигрышем
                    </button>
                  )}
                  {isAdmin && (
                    <button
                      type="button"
                      disabled={deletePending}
                      className="block w-full px-3 py-1.5 text-left text-[13px] text-odoo-danger hover:bg-odoo-bg disabled:opacity-60"
                      onClick={() => onOpenDelete()}
                    >
                      Удалить лид
                    </button>
                  )}
                </div>
              </>
            )}
          </span>
        ) : null
      }
      stats={
        !isNew ? (
          <span className="inline-flex h-[34px] items-center gap-2 rounded-[4px] border border-odoo-border bg-odoo-surface px-2.5">
            <FileText className="h-4 w-4 text-odoo-text-muted" />
            <span className="flex flex-col items-start leading-[13px]">
              <span className="text-[12px] text-odoo-text">Все заявки</span>
              <span className="text-[11px] text-odoo-text-muted">{shipmentsCount}</span>
            </span>
          </span>
        ) : null
      }
      pager={
        !isNew && pager ? (
          <span className="flex items-center gap-1">
            <span className="whitespace-nowrap text-[13px] text-odoo-text-muted [font-variant-numeric:tabular-nums]">
              {pager.position} / {pager.total}
            </span>
            <span className="inline-flex h-7 overflow-hidden rounded-[4px] border border-odoo-border bg-odoo-surface">
              <button
                type="button"
                aria-label="Предыдущий лид"
                disabled={!pager.prev_id}
                onClick={() => onPrevLead()}
                className="inline-flex w-7 items-center justify-center text-odoo-text-muted transition-colors hover:bg-odoo-bg disabled:opacity-40"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                aria-label="Следующий лид"
                disabled={!pager.next_id}
                onClick={() => onNextLead()}
                className="inline-flex w-7 items-center justify-center border-l border-odoo-border text-odoo-text-muted transition-colors hover:bg-odoo-bg disabled:opacity-40"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
            </span>
          </span>
        ) : null
      }
    />
  );
}
