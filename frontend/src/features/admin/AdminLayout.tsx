import { Calculator, ShieldCheck, Users, type LucideIcon } from "lucide-react";
import { Navigate, NavLink, Outlet } from "react-router-dom";

import { AppShell, Breadcrumb } from "@/app/layout/AppShell";
import { useMe } from "@/shared/api/hooks";
import { useUiView } from "@/shared/lib/ui-view";
import "./admin-new-view.css";

const LINKS: { to: string; label: string; icon: LucideIcon }[] = [
  { to: "/admin/users", label: "Пользователи", icon: Users },
  { to: "/admin/accountants", label: "Бухгалтеры", icon: Calculator },
  { to: "/admin/security", label: "Безопасность", icon: ShieldCheck },
];

export function AdminLayout() {
  // Настоящая проверка прав живёт на бэкенде: каждая admin-ручка делает
  // её сама. Этот редирект — только удобство: не-админ, случайно открывший
  // /admin по прямой ссылке, не увидит пустой экран и ворох ошибок 403 от
  // дочерних запросов, а сразу уйдёт на главную.
  const { data: user, isLoading } = useMe();
  const [uiView] = useUiView(user?.id);

  if (isLoading) return null;
  if (user && user.role !== "admin") return <Navigate to="/" replace />;

  return (
    <AppShell>
      <div className="nv-admin-page">
        <div className="nv-admin-page__breadcrumb">
          <Breadcrumb items={["Панель управления"]} />
        </div>
        <div className="flex nv-admin-page__layout">
          <aside className="w-48 shrink-0 border-r border-odoo-border-light bg-odoo-surface p-3 nv-admin-page__aside">
            {uiView === "new" && <p className="nv-admin-page__nav-label">Разделы панели</p>}
            <nav aria-label="Разделы панели управления" className="nv-admin-page__nav">
              {LINKS.map(({ to, label, icon: Icon }) => (
                <NavLink
                  key={to}
                  to={to}
                  className={({ isActive }) =>
                    `nv-admin-page__link block rounded-[4px] px-2 py-1.5 text-sm transition-colors hover:bg-odoo-surface-hover ${isActive ? "bg-odoo-primary/10 font-semibold text-odoo-primary" : "text-odoo-text"}`
                  }
                >
                  {uiView === "new" && <Icon aria-hidden="true" className="nv-admin-page__icon" />}
                  <span>{label}</span>
                </NavLink>
              ))}
            </nav>
          </aside>
          <div className="min-w-0 flex-1 p-4 nv-admin-page__content">
            <Outlet />
          </div>
        </div>
      </div>
    </AppShell>
  );
}
