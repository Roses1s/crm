import { useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { Package } from "lucide-react";

import { AppShell, ControlPanel } from "@/app/layout/AppShell";
import { BoardSuggestions } from "@/features/crm/board/BoardSuggestions";
import { useMe, useShipments } from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import {
  NewViewAlert,
  NewViewAvatar,
  NewViewBadge,
  NewViewEmptyState,
} from "@/shared/ui/new-view-primitives";
import { EmployeeBanner } from "./employee-banner";
import { formatShipmentDate, SHIPMENT_STATUS } from "./shipment-status";
import { formatMoney } from "./money";
import "./shipments-new-view.css";

const SHIPMENT_STATUS_FILTERS = [
  { value: "", label: "Все" },
  { value: "new", label: "Новые" },
  { value: "checked", label: "Проверены" },
  { value: "loaded", label: "Загружены" },
  { value: "unloaded", label: "Выгружены" },
] as const;

/** Инициалы продавца для квадратного аватара (не более двух букв). */
function initials(name: string | null | undefined): string {
  if (!name) return "—";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "—";
  return (parts[0][0] + (parts[1]?.[0] ?? "")).toUpperCase();
}

/** Список заявок. Фильтр по статусу и поиск живут в адресной строке и
 *  уходят в запрос к API. */
export function ShipmentsPage() {
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const status = params.get("status") ?? "";
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const { data: me } = useMe();
  const [uiView] = useUiView(me?.id);
  const isNewView = uiView === "new";
  const isAdmin = me?.role === "admin";
  // Администратор может оставить в списке заявки одного сотрудника: его
  // номер живёт в адресе (?employee=N), ссылку можно переслать. Менеджеру
  // отбор не показываем — сервер на такой запрос всё равно ответит 403.
  const employeeParam = Number(params.get("employee"));
  const employeeId =
    isAdmin && Number.isInteger(employeeParam) && employeeParam > 0 ? employeeParam : null;
  const {
    data: shipmentsPage,
    isLoading,
    isError,
    isFetchNextPageError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useShipments(status, search, employeeId);
  const shipments = shipmentsPage?.items ?? [];
  const totals = shipmentsPage?.totals;

  // Поиск отправляем с задержкой 300 мс и пишем в адресную строку через
  // replace — как на «Лидах» и «Клиентах» (KanbanPage/CustomersPage):
  // иначе запрос к API улетал бы на каждое нажатие клавиши, а история
  // браузера забивалась бы записью на каждый символ и ломала кнопку
  // «Назад».
  useEffect(() => {
    const timer = setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (searchInput) next.set("search", searchInput);
          else next.delete("search");
          return next;
        },
        { replace: true },
      );
    }, 300);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchInput]);

  /** Меняет один параметр адреса, не трогая остальные параметры. */
  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  const statusFilter = (
    <select
      className="h-8 rounded-[3px] border border-odoo-border bg-odoo-surface-sunken px-2 text-[13px] text-odoo-text-muted outline-none transition-colors hover:border-odoo-border focus:border-odoo-focus/40"
      value={status}
      onChange={(e) => setFilter("status", e.target.value)}
    >
      <option value="">Все статусы</option>
      {Object.entries(SHIPMENT_STATUS).map(([k, v]) => (
        <option key={k} value={k}>
          {v.label}
        </option>
      ))}
    </select>
  );

  return (
    <AppShell>
      <ControlPanel
        title="Заявки"
        createTo="/shipments/new"
        status={isNewView ? undefined : statusFilter}
        count={shipmentsPage?.total ?? 0}
        loadedCount={shipments.length}
        search={searchInput}
        onSearch={setSearchInput}
        searchSuggestions={
          isAdmin ? (
            <BoardSuggestions
              query={searchInput}
              excludeUserId={employeeId}
              actionLabel="показать заявки"
              newView={isNewView}
              onPick={(userId) => {
                // Строку поиска очищаем: фамилия была нужна только для
                // выбора сотрудника из подсказок.
                setSearchInput("");
                setFilter("employee", String(userId));
              }}
            />
          ) : undefined
        }
      />

      {employeeId !== null && (
        <EmployeeBanner
          userId={employeeId}
          onLeave={() => setFilter("employee", "")}
          newView={isNewView}
        />
      )}

      {isNewView && (
        <div className="crm-shipments-status-filter" role="group" aria-label="Фильтр по статусу">
          {SHIPMENT_STATUS_FILTERS.map((filter) => (
            <button
              key={filter.value || "all"}
              type="button"
              className="crm-shipments-status-filter__chip"
              aria-pressed={status === filter.value}
              onClick={() => setFilter("status", filter.value)}
            >
              {filter.label}
            </button>
          ))}
        </div>
      )}

      {isNewView && isError && !isFetchNextPageError && (
        <NewViewAlert tone="danger" className="crm-shipments-load-error">
          <span>
            {shipments.length > 0
              ? "Не удалось обновить список заявок."
              : "Не удалось загрузить заявки."}
          </span>
          <button type="button" onClick={() => void refetch()}>
            Повторить
          </button>
        </NewViewAlert>
      )}

      {isNewView && isFetchNextPageError && (
        <NewViewAlert tone="danger" className="crm-shipments-load-error">
          <span>Не удалось загрузить следующую страницу заявок.</span>
          <button type="button" onClick={() => void fetchNextPage()}>
            Повторить
          </button>
        </NewViewAlert>
      )}

      <div className={isNewView ? "crm-shipments-page--new" : "flex-1 overflow-auto"}>
        {isNewView && isLoading && (
          <span className="sr-only" role="status">
            Загрузка заявок…
          </span>
        )}
        <div className={isNewView ? "crm-shipments-table-wrap" : undefined}>
          <table
            className={`w-full border-collapse text-[13px]${isNewView ? " nv-table crm-shipments-table--new" : ""}`}
          >
            <thead className="sticky top-0 z-10 bg-odoo-surface-sunken text-odoo-text-muted">
              <tr className="border-b border-odoo-border">
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">Номер</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">
                  Дата создания
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">Продавец</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">Клиент</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">
                  Перевозчик
                </th>
                <th className="whitespace-nowrap px-3 py-2.5 text-left font-semibold">Статус</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">Маржа</th>
                <th className="whitespace-nowrap px-3 py-2.5 text-right font-semibold">Всего</th>
              </tr>
            </thead>
            <tbody>
              {isNewView &&
                isLoading &&
                Array.from({ length: 5 }, (_, row) => (
                  <tr
                    key={`loading-${row}`}
                    aria-hidden="true"
                    className="crm-shipments-table__skeleton-row"
                  >
                    {Array.from({ length: 8 }, (_, column) => (
                      <td key={column}>
                        <span
                          className={`nv-skeleton crm-shipments-skeleton crm-shipments-skeleton--${column}`}
                        />
                      </td>
                    ))}
                  </tr>
                ))}
              {!isNewView && !isLoading && shipments.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-3 py-8 text-center text-odoo-text-muted">
                    Заявок нет.
                  </td>
                </tr>
              )}
              {shipments.map((s) => {
                const st = SHIPMENT_STATUS[s.status] ?? SHIPMENT_STATUS.new;
                return (
                  <tr
                    key={s.id}
                    onClick={() => navigate(`/shipments/${s.id}`)}
                    className={
                      isNewView
                        ? "crm-shipments-table__row"
                        : "cursor-pointer border-b border-odoo-border-light bg-odoo-surface transition-colors hover:bg-odoo-bg"
                    }
                  >
                    <td className="whitespace-nowrap px-3 py-2 font-medium text-odoo-action">
                      {/* Настоящая ссылка поддерживает клавиатуру, Ctrl/средний клик
                        и копирование адреса; всплытие не запускает навигацию повторно. */}
                      <Link
                        to={`/shipments/${s.id}`}
                        onClick={(e) => e.stopPropagation()}
                        className={isNewView ? "crm-shipments-table__link" : "hover:underline"}
                      >
                        {s.number}
                      </Link>
                    </td>
                    <td
                      className={
                        isNewView
                          ? "crm-shipments-table__date"
                          : "whitespace-nowrap px-3 py-2 text-odoo-text-muted"
                      }
                    >
                      {formatShipmentDate(s.created_at)}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {isNewView ? (
                        <span className="crm-shipments-table__seller">
                          <NewViewAvatar initials={initials(s.seller_name)} size="context" />
                          <span>{s.seller_name || "—"}</span>
                        </span>
                      ) : (
                        <span className="flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-[4px] bg-odoo-avatar text-[10px] font-semibold text-white">
                            {initials(s.seller_name)}
                          </span>
                          <span className="text-odoo-text">{s.seller_name || "—"}</span>
                        </span>
                      )}
                    </td>
                    <td
                      className={
                        isNewView ? "crm-shipments-table__client-cell" : "px-3 py-2 text-odoo-text"
                      }
                    >
                      <div className={isNewView ? "crm-shipments-table__client" : undefined}>
                        {s.lead_name}
                      </div>
                      {isNewView && (
                        <div className="crm-shipments-table__route">{s.route || "—"}</div>
                      )}
                    </td>
                    <td
                      className={
                        isNewView
                          ? "crm-shipments-table__carrier"
                          : "whitespace-nowrap px-3 py-2 text-odoo-text-muted"
                      }
                    >
                      {s.carrier_name || "—"}
                    </td>
                    <td className="whitespace-nowrap px-3 py-2">
                      {isNewView ? (
                        <NewViewBadge
                          tone={
                            s.status === "new"
                              ? "warning"
                              : s.status === "checked"
                                ? "info"
                                : "success"
                          }
                          className="crm-shipments-table__status"
                        >
                          {st.label}
                        </NewViewBadge>
                      ) : (
                        <span
                          className={`inline-flex rounded-[10px] px-2 py-0.5 text-[11px] font-medium ${st.cls}`}
                        >
                          {st.label}
                        </span>
                      )}
                    </td>
                    {/* Маржу и «Всего» считает сервер — фронтенд только
                      форматирует (см. money.ts и models/shipment.py). */}
                    <td
                      className={
                        isNewView
                          ? `crm-shipments-table__money ${s.margin != null && Number(s.margin) < 0 ? "crm-shipments-table__money--minus" : "crm-shipments-table__money--plus"}`
                          : "whitespace-nowrap px-3 py-2 text-right font-medium tabular-nums text-odoo-text"
                      }
                    >
                      {formatMoney(s.margin)}
                    </td>
                    <td
                      className={
                        isNewView
                          ? "crm-shipments-table__money"
                          : "whitespace-nowrap px-3 py-2 text-right tabular-nums text-odoo-text"
                      }
                    >
                      {formatMoney(s.customer_total)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
            {/* Строка итогов: суммы по всему текущему отбору (считает сервер по
              фильтру, а не по показанной странице — см. ShipmentTotals).
              Приклеена к низу прокрутки, чтобы итоги были видны всегда. */}
            {shipments.length > 0 && (
              <tfoot
                className={
                  isNewView
                    ? "crm-shipments-table__tfoot"
                    : "sticky bottom-0 z-10 border-t border-odoo-border bg-odoo-surface-sunken"
                }
              >
                <tr className={isNewView ? "crm-shipments-table__total-row" : undefined}>
                  <td
                    colSpan={6}
                    className={
                      isNewView
                        ? "crm-shipments-table__total-label"
                        : "whitespace-nowrap px-3 py-2 text-left font-semibold text-odoo-text-muted"
                    }
                  >
                    Итого
                  </td>
                  <td
                    className={
                      isNewView
                        ? `crm-shipments-table__money crm-shipments-table__total-money ${Number(totals?.margin ?? 0) < 0 ? "crm-shipments-table__money--minus" : "crm-shipments-table__money--plus"}`
                        : "whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-odoo-text"
                    }
                  >
                    {formatMoney(totals?.margin)}
                  </td>
                  <td
                    className={
                      isNewView
                        ? "crm-shipments-table__money crm-shipments-table__total-money"
                        : "whitespace-nowrap px-3 py-2 text-right font-semibold tabular-nums text-odoo-text"
                    }
                  >
                    {formatMoney(totals?.customer_total)}
                  </td>
                </tr>
              </tfoot>
            )}
          </table>
          {hasNextPage && shipmentsPage && (!isNewView || !isFetchNextPageError) && (
            <div className={isNewView ? "crm-shipments-show-more" : "flex justify-center py-3"}>
              <button
                type="button"
                disabled={isFetchingNextPage}
                onClick={() => void fetchNextPage()}
                className={
                  isNewView
                    ? "crm-shipments-show-more__button"
                    : "rounded-[3px] border border-odoo-border bg-odoo-surface px-3 py-1.5 text-[13px] text-odoo-action hover:bg-odoo-bg disabled:cursor-wait disabled:opacity-60"
                }
              >
                {isFetchingNextPage
                  ? "Загрузка…"
                  : `Показать ещё ${Math.min(shipmentsPage.limit, shipmentsPage.total - shipments.length)} из ${shipmentsPage.total}`}
              </button>
            </div>
          )}
          {isNewView && !isLoading && !isError && shipments.length === 0 && (
            <div className="crm-shipments-empty-wrap">
              <NewViewEmptyState
                icon={<Package size={20} strokeWidth={1.8} />}
                title={search.trim() ? "Ничего не найдено" : "Заявок нет"}
                description={
                  search.trim()
                    ? "Измените поисковый запрос и попробуйте снова."
                    : "Выберите другой статус или создайте новую заявку."
                }
              />
            </div>
          )}
        </div>
      </div>
    </AppShell>
  );
}
