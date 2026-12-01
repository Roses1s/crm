import { createContext, useContext, type ReactNode } from "react";
import { ChevronDown, LayoutGrid, List, Search, Settings } from "lucide-react";
import { Link, useLocation } from "react-router-dom";
import { Navbar } from "@/app/layout/Navbar";
import { useMe } from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import "./app-shell.css";

/** Новая компоновка меняет только представление слотов, а не страницы. */
const NewShellContext = createContext(false);

/** Скрывает только устаревший экранный декор в новом каркасе. */
export function LegacyShellOnly({ children }: { children: ReactNode }) {
  return useContext(NewShellContext) ? null : children;
}

/** Показывает отдельное представление страницы только в новой оболочке. */
export function NewShellOnly({ children }: { children: ReactNode }) {
  return useContext(NewShellContext) ? children : null;
}

/**
 * Каркас приложения: навигация и общая панель страницы.
 *
 * ControlPanel остаётся владельцем поиска и действий конкретной страницы;
 * в новом виде его те же элементы становятся верхней строкой.
 */
export function Breadcrumb({ items }: { items: string[] }) {
  return (
    <div className="nv-shell-breadcrumb text-sm text-odoo-text-muted">
      {items.map((item, i) => (
        <span key={`${item}-${i}`}>
          {i > 0 && <span className="mx-1.5 text-odoo-text-light">/</span>}
          <span className={i === items.length - 1 ? "font-medium text-odoo-text" : ""}>{item}</span>
        </span>
      ))}
    </div>
  );
}

export function ControlPanel({
  title = "Лиды",
  crumbs,
  status,
  cog,
  stats,
  pager,
  onNew,
  children,
  search,
  onSearch,
  searchSuggestions,
  onSettings,
  createTo,
  view,
  onView,
  count,
  loadedCount,
  newOnly = false,
}: {
  title?: string;
  crumbs?: { label: string; to?: string }[];
  status?: ReactNode;
  cog?: ReactNode;
  stats?: ReactNode;
  pager?: ReactNode;
  onNew?: () => void;
  children?: ReactNode;
  search?: string;
  onSearch?: (value: string) => void;
  /** Выпадающий список под строкой поиска (например, доски сотрудников). */
  searchSuggestions?: ReactNode;
  onSettings?: () => void;
  /** Ссылка кнопки «Новый»: вместо мутации просто переход. */
  createTo?: string;
  view?: "kanban" | "list";
  onView?: (v: "kanban" | "list") => void;
  /** Общее количество по текущему отбору. */
  count?: number;
  /** Сколько записей уже загружено; без этого поля показывается весь
   *  диапазон. */
  loadedCount?: number;
  /** Заголовок нужен только новому каркасу; старый экран не меняется. */
  newOnly?: boolean;
}) {
  const newShell = useContext(NewShellContext);

  const startContent = (
    <>
      {createTo && (
        <Link
          to={createTo}
          className="inline-flex h-8 items-center rounded-[3px] bg-odoo-primary px-3 text-[13px] font-medium text-white transition-colors hover:bg-odoo-primary-hover nv-control-panel__new"
        >
          Новый
        </Link>
      )}
      {onNew && (
        <button
          type="button"
          onClick={onNew}
          className="inline-flex h-8 shrink-0 items-center rounded-[3px] bg-odoo-primary px-3 text-[13px] font-medium text-white transition-colors hover:bg-odoo-primary-hover nv-control-panel__new"
        >
          Новый
        </button>
      )}
      {crumbs && crumbs.length > 0 ? (
        <nav
          aria-label="Хлебные крошки"
          className="flex min-w-0 flex-col justify-center nv-control-panel__heading"
        >
          {crumbs.length > 1 && (
            <span className="flex items-center gap-1 text-[12px] leading-[15px]">
              {crumbs.slice(0, -1).map((crumb, i) => (
                <span key={`${crumb.label}-${i}`} className="flex items-center gap-1">
                  {i > 0 && <span className="text-odoo-text-light">/</span>}
                  {crumb.to ? (
                    <Link to={crumb.to} className="font-semibold text-odoo-action hover:underline">
                      {crumb.label}
                    </Link>
                  ) : (
                    <span className="text-odoo-text-muted">{crumb.label}</span>
                  )}
                </span>
              ))}
            </span>
          )}
          <span className="flex min-w-0 items-center gap-1">
            <span className="truncate text-[14px] font-medium leading-[18px] text-odoo-text nv-control-panel__title">
              {crumbs[crumbs.length - 1].label}
            </span>
            {(cog || status) && (
              <span className="flex shrink-0 items-center gap-0.5">
                {cog}
                {status}
              </span>
            )}
          </span>
        </nav>
      ) : (
        <span className="flex items-center gap-1 nv-control-panel__heading">
          <span className="text-[14px] font-medium leading-none text-odoo-text nv-control-panel__title">
            {title}
          </span>
          {(cog || status) && (
            <span className="flex shrink-0 items-center gap-0.5">
              {cog}
              {status}
            </span>
          )}
        </span>
      )}
    </>
  );

  const settingsButton = onSettings ? (
    <button
      type="button"
      className="inline-flex h-8 w-8 items-center justify-center rounded-sm text-odoo-text-muted hover:bg-odoo-bg hover:text-odoo-text nv-control-panel__settings"
      onClick={onSettings}
      title="Настройки"
      aria-label="Настройки"
    >
      <Settings className="h-4 w-4" />
    </button>
  ) : null;

  return (
    <div
      className={`sticky top-10 z-30 shrink-0 border-b border-odoo-border-light bg-odoo-surface nv-control-panel${newOnly ? " nv-control-panel--new-only" : ""}`}
      data-has-search={onSearch ? "true" : "false"}
      hidden={newOnly && !newShell}
    >
      <div className="relative flex min-h-14 flex-wrap items-center gap-2 px-4 py-1 md:flex-nowrap md:py-0 nv-control-panel__row">
        {newShell ? <div className="nv-control-panel__start">{startContent}</div> : startContent}
        {stats && (
          <div className="pointer-events-none absolute inset-x-0 hidden justify-center lg:flex nv-control-panel__stats">
            <div className="pointer-events-auto flex items-center gap-2">{stats}</div>
          </div>
        )}
        {!newShell && settingsButton}
        {onSearch && (
          <div className="pointer-events-none order-last flex w-full justify-center md:absolute md:inset-x-0 md:order-none md:w-auto nv-control-panel__search">
            <div className="pointer-events-auto relative w-full md:w-[min(100%,600px)] nv-control-panel__search-inner">
              <div className="flex h-8 w-full items-stretch overflow-hidden rounded-[3px] border border-odoo-border bg-odoo-surface-sunken shadow-xs transition-[border-color,box-shadow] focus-within:border-odoo-accent-line/70 focus-within:ring-1 focus-within:ring-odoo-accent-line/20 nv-control-panel__search-frame">
                <span className="flex items-center pl-3 pr-2">
                  <Search className="h-4 w-4 shrink-0 text-odoo-search-icon nv-control-panel__search-icon" />
                </span>
                <input
                  value={search ?? ""}
                  onChange={(e) => onSearch(e.target.value)}
                  placeholder={newShell ? "Поиск" : "Поиск..."}
                  aria-label="Поиск"
                  className="min-w-0 flex-1 bg-transparent pr-2 text-[13px] outline-none placeholder:text-odoo-search-placeholder nv-control-panel__search-input"
                />
                {onSettings && (
                  <button
                    type="button"
                    className="flex w-9 shrink-0 items-center justify-center border-l border-odoo-search-divider text-odoo-search-action hover:bg-odoo-search-action-hover nv-control-panel__search-settings"
                    onClick={onSettings}
                    title="Параметры поиска"
                    aria-label="Параметры поиска"
                  >
                    <ChevronDown className="h-4 w-4" />
                  </button>
                )}
              </div>
              {searchSuggestions}
            </div>
          </div>
        )}
        {newShell && settingsButton}
        <div className="relative z-10 ml-auto flex items-center gap-1 nv-control-panel__right">
          {pager}
          {typeof count === "number" && count > 0 && (
            <span
              className="mr-1 whitespace-nowrap text-[13px] leading-none text-odoo-text-muted [font-variant-numeric:tabular-nums] nv-control-panel__count"
              aria-label={`Записей: ${count}`}
            >
              {loadedCount === undefined
                ? `1-${count} / ${count}`
                : `${loadedCount > 0 ? `1-${Math.min(loadedCount, count)}` : "0"} / ${count}`}
            </span>
          )}
          {onView && (
            <span className="mr-1 inline-flex h-8 overflow-hidden rounded-[3px] border border-odoo-border bg-odoo-surface-sunken nv-control-panel__view-toggle">
              <button
                type="button"
                className={`inline-flex w-8 items-center justify-center border-r border-odoo-border transition-colors nv-control-panel__view-button ${view !== "list" ? "bg-odoo-accent-soft text-odoo-action" : "text-odoo-text-muted hover:bg-odoo-bg"}`}
                onClick={() => onView("kanban")}
                title="Канбан"
                aria-label="Канбан"
                aria-pressed={view !== "list"}
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                className={`inline-flex w-8 items-center justify-center transition-colors nv-control-panel__view-button ${view === "list" ? "bg-odoo-accent-soft text-odoo-action" : "text-odoo-text-muted hover:bg-odoo-bg"}`}
                onClick={() => onView("list")}
                title="Список"
                aria-label="Список"
                aria-pressed={view === "list"}
              >
                <List className="h-4 w-4" />
              </button>
            </span>
          )}
        </div>
        {children}
      </div>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const location = useLocation();
  const { data: user } = useMe();
  const [uiView] = useUiView(user?.id);
  // Корневой путь — прежний лаунчер: новое оформление оболочки там не включаем.
  const newShell = uiView === "new" && location.pathname !== "/";

  return (
    <NewShellContext.Provider value={newShell}>
      <div
        className="crm-app-shell min-h-screen bg-odoo-bg"
        data-shell-mode={newShell ? "new" : "legacy"}
      >
        <Navbar />
        {children}
      </div>
    </NewShellContext.Provider>
  );
}
