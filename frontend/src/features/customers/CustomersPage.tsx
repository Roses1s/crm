import { useEffect, useState } from "react";
import { LayoutGrid, List } from "lucide-react";
import { useSearchParams } from "react-router-dom";

import { AppShell, ControlPanel } from "@/app/layout/AppShell";
import { CustomerTable } from "@/features/customers/CustomerTable";
import { CustomerTile } from "@/features/customers/CustomerTile";
import { useCustomers, useMe } from "@/shared/api/hooks";
import { useCustomerLayout } from "@/features/customers/customer-layout";
import { useUiView } from "@/shared/lib/ui-view";
import { NewViewAlert, NewViewEmptyState } from "@/shared/ui/new-view-primitives";

import "./customers-new-view.css";

/** Что показывать: всё вперемешку, только активных или только проигранных. */
type CustomersView = "all" | "active" | "lost";
const CUSTOMER_FILTERS: readonly { value: CustomersView; label: string }[] = [
  { value: "all", label: "Все" },
  { value: "active", label: "Активные" },
  { value: "lost", label: "Проигранные" },
];

export function CustomersPage() {
  const [params, setParams] = useSearchParams();
  const search = params.get("search") ?? "";
  const [searchInput, setSearchInput] = useState(search);
  const rawView = params.get("view");
  const view: CustomersView = rawView === "active" || rawView === "lost" ? rawView : "all";
  const archived = view === "all" ? null : view === "lost";
  const { data: me } = useMe();
  const [uiView] = useUiView(me?.id);
  const [layout, setLayout] = useCustomerLayout(me?.id);
  const isNewView = uiView === "new";

  // Переходы Назад/Вперёд и прямые ссылки обновляют поле поиска, не сбрасывая
  // его из-за смены раскладки или другого URL-фильтра.
  useEffect(() => {
    setSearchInput(search);
  }, [search]);

  function setView(next: CustomersView) {
    setParams(
      (prev) => {
        const nextParams = new URLSearchParams(prev);
        if (next === "all") nextParams.delete("view");
        else nextParams.set("view", next);
        return nextParams;
      },
      { replace: true },
    );
  }

  useEffect(() => {
    if (searchInput === search) return;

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
  }, [searchInput, search, setParams]);

  const {
    data: customersPage,
    isLoading,
    isError,
    isFetchNextPageError,
    hasNextPage,
    isFetchingNextPage,
    fetchNextPage,
    refetch,
  } = useCustomers(search, archived);
  const customers = customersPage?.items ?? [];

  const viewFilter = (
    <select
      className="h-8 rounded-[3px] border border-odoo-border bg-odoo-surface-sunken px-2 text-[13px] text-odoo-text-muted outline-none transition-colors hover:border-odoo-border focus:border-odoo-focus/40"
      value={view}
      onChange={(event) => setView(event.target.value as CustomersView)}
      aria-label="Показывать клиентов"
    >
      <option value="all">Все клиенты</option>
      <option value="active">Активные</option>
      <option value="lost">Проигранные</option>
    </select>
  );

  const layoutToggle = isNewView ? (
    <div className="crm-customers-layout-toggle" role="group" aria-label="Представление клиентов">
      <button
        type="button"
        aria-label="Плитки"
        title="Плитки"
        aria-pressed={layout === "tiles"}
        onClick={() => setLayout("tiles")}
      >
        <LayoutGrid aria-hidden="true" />
      </button>
      <button
        type="button"
        aria-label="Таблица"
        title="Таблица"
        aria-pressed={layout === "table"}
        onClick={() => setLayout("table")}
      >
        <List aria-hidden="true" />
      </button>
    </div>
  ) : undefined;

  return (
    <AppShell>
      <ControlPanel
        title="Клиенты"
        status={isNewView ? undefined : viewFilter}
        search={searchInput}
        onSearch={setSearchInput}
        count={customersPage?.total || undefined}
        loadedCount={customers.length}
        pager={layoutToggle}
      />

      {isNewView ? (
        <main className="crm-customers-page--new" data-testid="customers-page-new">
          <div className="crm-customers-filter" role="group" aria-label="Фильтр по состоянию">
            {CUSTOMER_FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={view === filter.value}
                onClick={() => setView(filter.value)}
              >
                {filter.label}
              </button>
            ))}
          </div>

          {isError && !isFetchNextPageError && (
            <NewViewAlert tone="danger" className="crm-customers-load-error">
              <span>
                {customers.length > 0
                  ? "Не удалось обновить список клиентов."
                  : "Не удалось загрузить клиентов."}
              </span>
              <button type="button" onClick={() => void refetch()}>
                Повторить
              </button>
            </NewViewAlert>
          )}

          {isFetchNextPageError && (
            <NewViewAlert tone="danger" className="crm-customers-load-error">
              <span>Не удалось загрузить следующую страницу клиентов.</span>
              <button type="button" onClick={() => void fetchNextPage()}>
                Повторить
              </button>
            </NewViewAlert>
          )}

          {isLoading ? (
            <div className={`crm-customers-loading crm-customers-loading--${layout}`}>
              <span className="sr-only" role="status">
                Загрузка клиентов…
              </span>
              {layout === "tiles" ? (
                <div className="crm-customers-tiles--new" aria-hidden="true">
                  {Array.from({ length: 6 }, (_, index) => (
                    <div key={index} className="crm-customers-tile-skeleton">
                      <span className="nv-skeleton crm-customers-skeleton-mark" />
                      <span className="nv-skeleton crm-customers-skeleton-line" />
                      <span className="nv-skeleton crm-customers-skeleton-line crm-customers-skeleton-line--short" />
                    </div>
                  ))}
                </div>
              ) : (
                <div className="crm-customers-table-skeleton" aria-hidden="true">
                  {Array.from({ length: 5 }, (_, index) => (
                    <span key={index} className="nv-skeleton" />
                  ))}
                </div>
              )}
            </div>
          ) : customers.length === 0 ? (
            isError ? null : (
              <NewViewEmptyState title="Клиенты не найдены." />
            )
          ) : layout === "tiles" ? (
            <>
              <div className="crm-customers-tiles--new">
                {customers.map((customer) => (
                  <CustomerTile key={customer.id} customer={customer} newView />
                ))}
              </div>
              {hasNextPage && customersPage && (
                <div className="crm-customers-show-more">
                  <button
                    type="button"
                    disabled={isFetchingNextPage}
                    onClick={() => void fetchNextPage()}
                  >
                    {isFetchingNextPage
                      ? "Загрузка…"
                      : `Показать ещё ${Math.min(customersPage.limit, customersPage.total - customers.length)} из ${customersPage.total}`}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <CustomerTable customers={customers} />
              {hasNextPage && customersPage && (
                <div className="crm-customers-show-more">
                  <button
                    type="button"
                    disabled={isFetchingNextPage}
                    onClick={() => void fetchNextPage()}
                  >
                    {isFetchingNextPage
                      ? "Загрузка…"
                      : `Показать ещё ${Math.min(customersPage.limit, customersPage.total - customers.length)} из ${customersPage.total}`}
                  </button>
                </div>
              )}
            </>
          )}
        </main>
      ) : (
        <div className="min-h-[calc(100dvh-var(--odoo-record-control-panel-height))] bg-odoo-bg p-4">
          {isLoading ? (
            <p className="px-2 py-8 text-center text-[13px] text-odoo-text-muted">Загрузка…</p>
          ) : customers.length === 0 ? (
            <p className="rounded-md border border-dashed border-odoo-border bg-odoo-surface px-4 py-12 text-center text-[13px] text-odoo-text-muted">
              Клиенты не найдены.
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                {customers.map((customer) => (
                  <CustomerTile key={customer.id} customer={customer} />
                ))}
              </div>
              {hasNextPage && customersPage && (
                <div className="mt-4 flex justify-center">
                  <button
                    type="button"
                    disabled={isFetchingNextPage}
                    onClick={() => void fetchNextPage()}
                    className="rounded-[3px] border border-odoo-border bg-odoo-surface px-3 py-1.5 text-[13px] text-odoo-action hover:bg-odoo-bg disabled:cursor-wait disabled:opacity-60"
                  >
                    {isFetchingNextPage
                      ? "Загрузка…"
                      : `Показать ещё ${Math.min(customersPage.limit, customersPage.total - customers.length)} из ${customersPage.total}`}
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </AppShell>
  );
}
