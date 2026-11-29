import {
  ChevronLeft,
  ChevronRight,
  KanbanSquare,
  Landmark,
  LayoutGrid,
  Menu,
  Package,
  ShieldCheck,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import { logout, useMe } from "@/shared/api/hooks";
import { toggleTheme, useTheme } from "@/shared/lib/theme";
import { useUiView } from "@/shared/lib/ui-view";

type NavigationItem = { to: string; label: string; icon: LucideIcon };

const SIDEBAR_STORAGE_PREFIX = "crm.sidebar.";
const SIDEBAR_STORAGE_SUFFIX = ".v1";

function sidebarStorageKey(userId: number | undefined): string | null {
  return Number.isSafeInteger(userId) && (userId ?? 0) > 0
    ? `${SIDEBAR_STORAGE_PREFIX}${userId}${SIDEBAR_STORAGE_SUFFIX}`
    : null;
}

function readSidebarCollapsed(userId: number | undefined): boolean {
  const key = sidebarStorageKey(userId);
  if (!key || typeof window === "undefined") return false;

  try {
    return window.localStorage.getItem(key) === "collapsed";
  } catch {
    return false;
  }
}

function writeSidebarCollapsed(userId: number | undefined, collapsed: boolean): void {
  const key = sidebarStorageKey(userId);
  if (!key || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(key, collapsed ? "collapsed" : "expanded");
  } catch {
    // Панель остаётся переключаемой в текущей вкладке, даже если storage закрыт.
  }
}

function getVisibleFocusableElements(container: HTMLElement): HTMLElement[] {
  return Array.from(
    container.querySelectorAll<HTMLElement>(
      'a[href], button:not([disabled]), [tabindex]:not([tabindex="-1"])',
    ),
  ).filter((element) => {
    const style = window.getComputedStyle(element);
    return (
      element.tabIndex >= 0 &&
      style.display !== "none" &&
      style.visibility !== "hidden" &&
      element.getAttribute("aria-hidden") !== "true"
    );
  });
}

function NavigationLinks({
  items,
  collapsed,
  onNavigate,
}: {
  items: readonly NavigationItem[];
  collapsed: boolean;
  onNavigate?: () => void;
}) {
  return (
    <>
      {items.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          onClick={onNavigate}
          title={collapsed ? label : undefined}
          aria-label={collapsed ? label : undefined}
          className={({ isActive }) => `nv-shell-nav-link${isActive ? " is-active" : ""}`}
        >
          <Icon aria-hidden="true" />
          <span className="nv-shell-nav-link__label">{label}</span>
        </NavLink>
      ))}
    </>
  );
}

/**
 * Верхняя панель старого вида. Для нового вида эта же точка подключения
 * показывает боковую навигацию и переносит действия профиля в верхнюю строку.
 */
export function Navbar() {
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [mobileNavigationOpen, setMobileNavigationOpen] = useState(false);
  const navigate = useNavigate();
  const location = useLocation();
  const theme = useTheme();
  const { data: user } = useMe();
  const [uiView, setUiView] = useUiView(user?.id);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(() => readSidebarCollapsed(user?.id));
  const profileRef = useRef<HTMLDivElement>(null);
  const mobileMenuButtonRef = useRef<HTMLButtonElement>(null);
  const sidebarRef = useRef<HTMLElement>(null);
  const letter = (user?.first_name || user?.email || "U").slice(0, 1).toUpperCase();
  const fullName =
    [user?.last_name, user?.first_name].filter(Boolean).join(" ") || user?.email || "Сотрудник";
  const isNewShell = uiView === "new" && location.pathname !== "/";

  useEffect(() => {
    setMobileNavigationOpen(false);
  }, [location.pathname, uiView]);

  useEffect(() => {
    setSidebarCollapsed(readSidebarCollapsed(user?.id));
  }, [user?.id]);

  useEffect(() => {
    const key = sidebarStorageKey(user?.id);
    if (!key) return;

    function syncSidebarPreference(event: StorageEvent) {
      if (event.key === key || event.key === null) {
        setSidebarCollapsed(readSidebarCollapsed(user?.id));
      }
    }

    window.addEventListener("storage", syncSidebarPreference);
    return () => window.removeEventListener("storage", syncSidebarPreference);
  }, [user?.id]);

  useEffect(() => {
    if (!menu) return;

    function closeOnOutsidePointer(event: PointerEvent) {
      if (!profileRef.current?.contains(event.target as Node)) setMenu(false);
    }

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") setMenu(false);
    }

    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
    };
  }, [menu]);

  useEffect(() => {
    if (!mobileNavigationOpen) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const drawer = sidebarRef.current;
    if (drawer) getVisibleFocusableElements(drawer)[0]?.focus();

    function keepFocusInside(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        closeMobileNavigation();
        return;
      }

      if (event.key !== "Tab" || !drawer) return;
      const items = getVisibleFocusableElements(drawer);
      if (items.length === 0) {
        event.preventDefault();
        return;
      }

      const first = items[0];
      const last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", keepFocusInside);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", keepFocusInside);
    };
  }, [mobileNavigationOpen]);

  useEffect(() => {
    if (!mobileNavigationOpen) return;

    function closeOnDesktopResize() {
      if (window.innerWidth > 900) setMobileNavigationOpen(false);
    }

    window.addEventListener("resize", closeOnDesktopResize);
    return () => window.removeEventListener("resize", closeOnDesktopResize);
  }, [mobileNavigationOpen]);

  function closeMobileNavigation() {
    setMobileNavigationOpen(false);
    mobileMenuButtonRef.current?.focus();
  }

  const links = (
    <NavLink
      to="/crm"
      onClick={() => setSheet(false)}
      className={({ isActive }) =>
        `inline-flex h-10 items-center px-2 text-[13px] leading-none transition-colors ${
          isActive ? "font-medium text-odoo-text" : "text-odoo-text-soft hover:text-odoo-text"
        }`
      }
    >
      Лиды
    </NavLink>
  );

  // Меню профиля намеренно общее для обоих каркасов: сохраняются текущие
  // оформление, права, тема и настоящий выход с отзывом сессии.
  const profileActions = (
    <>
      <span
        className="max-w-36 truncate text-[13px] font-medium text-odoo-text sm:max-w-52"
        title={fullName}
      >
        {fullName}
      </span>
      <div ref={profileRef} className="relative">
        <button
          type="button"
          onClick={() => setMenu((v) => !v)}
          className="flex h-7 w-7 items-center justify-center rounded-sm bg-odoo-secondary text-[12px] font-semibold text-white hover:brightness-95"
          title={user?.email}
          aria-label="Меню профиля"
          aria-expanded={menu}
          aria-haspopup="menu"
        >
          {letter}
        </button>
        {menu && (
          <div
            role="menu"
            className="absolute right-0 mt-2 min-w-[200px] rounded-md border border-odoo-border bg-odoo-surface py-1 text-odoo-text shadow-lg"
          >
            <div className="px-3 py-1.5 text-xs text-odoo-text-muted">{user?.email}</div>
            {user?.role === "admin" && (
              <button
                type="button"
                className="block w-full px-3 py-1.5 text-left text-sm hover:bg-odoo-bg"
                onClick={() => {
                  setMenu(false);
                  navigate("/admin");
                }}
              >
                Панель управления
              </button>
            )}
            <button
              type="button"
              role="switch"
              aria-checked={theme === "dark"}
              aria-label="Тёмный режим"
              className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-odoo-bg"
              onClick={toggleTheme}
            >
              Тёмный режим
              <span
                className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors ${
                  theme === "dark" ? "bg-odoo-success" : "bg-odoo-border"
                }`}
              >
                <span
                  className={`absolute h-3 w-3 rounded-full bg-white transition-transform ${
                    theme === "dark" ? "translate-x-[18px]" : "translate-x-[2px]"
                  }`}
                />
              </span>
            </button>
            {user && (
              <button
                type="button"
                role="switch"
                aria-checked={uiView === "new"}
                aria-label="Новый вид"
                className="flex w-full items-center justify-between gap-3 px-3 py-1.5 text-left text-sm hover:bg-odoo-bg"
                onClick={() => setUiView(uiView === "new" ? "old" : "new")}
              >
                {uiView === "new" ? "Новый вид" : "Старый вид"}
                <span
                  className={`relative inline-flex h-4 w-8 shrink-0 items-center rounded-full transition-colors ${
                    uiView === "new" ? "bg-odoo-success" : "bg-odoo-border"
                  }`}
                >
                  <span
                    className={`absolute h-3 w-3 rounded-full bg-white transition-transform ${
                      uiView === "new" ? "translate-x-[18px]" : "translate-x-[2px]"
                    }`}
                  />
                </span>
              </button>
            )}
            <button
              type="button"
              className="block w-full px-3 py-1.5 text-left text-sm hover:bg-odoo-bg"
              onClick={() => {
                setMenu(false);
                logout();
                navigate("/login", { replace: true });
              }}
            >
              Выйти
            </button>
          </div>
        )}
      </div>
    </>
  );

  if (isNewShell) {
    const workItems: readonly NavigationItem[] = [
      { to: "/crm", label: "CRM", icon: KanbanSquare },
      { to: "/customers", label: "Клиенты", icon: Users },
      { to: "/shipments", label: "Заявки", icon: Package },
      { to: "/accounting", label: "Бухгалтерия", icon: Landmark },
    ];
    const adminItems: readonly NavigationItem[] =
      user?.role === "admin"
        ? [{ to: "/admin", label: "Администрирование", icon: ShieldCheck }]
        : [];

    function toggleSidebar() {
      const next = !sidebarCollapsed;
      setSidebarCollapsed(next);
      writeSidebarCollapsed(user?.id, next);
    }

    return (
      <>
        {mobileNavigationOpen && (
          <button
            type="button"
            className="nv-shell-scrim"
            aria-label="Закрыть меню нажатием на фон"
            onClick={closeMobileNavigation}
          />
        )}
        <aside
          ref={sidebarRef}
          id="crm-primary-navigation"
          className="nv-shell-sidebar"
          aria-label="Навигация CRM"
          aria-modal={mobileNavigationOpen ? true : undefined}
          role={mobileNavigationOpen ? "dialog" : undefined}
          data-collapsed={sidebarCollapsed ? "true" : "false"}
          data-mobile-open={mobileNavigationOpen ? "true" : "false"}
        >
          <div className="nv-shell-brand">
            <Link
              to="/crm"
              className="nv-shell-brand__link"
              aria-label="CRM Детроид — открыть CRM"
              title="На воронку лидов"
              onClick={closeMobileNavigation}
            >
              <span className="nv-shell-logo" aria-hidden="true" />
              <span className="nv-shell-brand__copy">
                <span className="nv-shell-brand__name">CRM Детроид</span>
                <span className="nv-shell-brand__subtitle">Детроид · транспортная компания</span>
              </span>
            </Link>
            <button
              type="button"
              className="nv-shell-sidebar__close"
              aria-label="Закрыть меню"
              onClick={closeMobileNavigation}
            >
              <X aria-hidden="true" />
            </button>
          </div>

          <nav aria-label="Основные разделы" className="nv-shell-nav" id="crm-primary-links">
            <span className="nv-shell-nav__label">Работа</span>
            <NavigationLinks
              items={workItems}
              collapsed={sidebarCollapsed && !mobileNavigationOpen}
              onNavigate={closeMobileNavigation}
            />
            {adminItems.length > 0 && (
              <div className="nv-shell-nav__admin">
                <span className="nv-shell-nav__label">Управление</span>
                <NavigationLinks
                  items={adminItems}
                  collapsed={sidebarCollapsed && !mobileNavigationOpen}
                  onNavigate={closeMobileNavigation}
                />
              </div>
            )}
          </nav>

          <div className="nv-shell-sidebar__footer">
            <button
              type="button"
              className="nv-shell-collapse"
              aria-label={sidebarCollapsed ? "Развернуть меню" : "Свернуть меню"}
              aria-expanded={!sidebarCollapsed}
              aria-controls="crm-primary-links"
              title={sidebarCollapsed ? "Развернуть меню" : "Свернуть меню"}
              onClick={toggleSidebar}
            >
              {sidebarCollapsed ? (
                <ChevronRight aria-hidden="true" />
              ) : (
                <ChevronLeft aria-hidden="true" />
              )}
              <span className="nv-shell-collapse__label">Свернуть меню</span>
            </button>
          </div>
        </aside>

        <button
          ref={mobileMenuButtonRef}
          type="button"
          className="nv-shell-mobile-toggle"
          aria-label="Открыть меню"
          aria-controls="crm-primary-navigation"
          aria-expanded={mobileNavigationOpen}
          onClick={() => setMobileNavigationOpen(true)}
        >
          <Menu aria-hidden="true" />
        </button>

        <div className="nv-shell-topbar-user">
          <Link to="/" className="nv-shell-launcher" title="Приложения" aria-label="Приложения">
            <LayoutGrid aria-hidden="true" />
          </Link>
          <div className="nv-shell-profile-actions">{profileActions}</div>
        </div>
      </>
    );
  }

  return (
    <nav className="sticky top-0 z-50 flex h-10 shrink-0 items-center bg-odoo-nav pl-3 pr-4 text-odoo-text">
      <button
        type="button"
        className="mr-2 inline-flex h-10 items-center md:hidden"
        onClick={() => setSheet(true)}
        aria-label="Меню"
      >
        <Menu className="h-5 w-5" />
      </button>
      <Link
        to="/"
        className="inline-flex h-10 items-center text-odoo-text-muted transition-colors hover:text-odoo-text"
        title="Приложения"
        aria-label="Приложения"
      >
        <LayoutGrid className="h-4 w-4" strokeWidth={1.75} />
      </Link>
      <Link
        to="/crm"
        className="ml-2 inline-flex h-10 items-center text-[14px] font-semibold leading-none text-odoo-text"
      >
        CRM
      </Link>
      <div className="ml-auto flex h-10 items-center gap-2">{profileActions}</div>

      {sheet && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Навигационное меню"
          className="fixed inset-0 z-[60] md:hidden"
        >
          <button
            type="button"
            aria-label="Закрыть меню нажатием на фон"
            className="absolute inset-0 bg-odoo-overlay/20"
            onClick={() => setSheet(false)}
          />
          <div className="relative h-full w-64 bg-odoo-surface p-4 shadow-lg">
            <div className="mb-4 flex items-center justify-between">
              <span className="font-semibold">CRM</span>
              <button type="button" aria-label="Закрыть меню" onClick={() => setSheet(false)}>
                <X className="h-5 w-5" />
              </button>
            </div>
            <div className="flex flex-col">{links}</div>
          </div>
        </div>
      )}
    </nav>
  );
}
