import { Suspense, lazy, useEffect, useRef } from "react";
import {
  createBrowserRouter,
  Navigate,
  RouterProvider,
  useLocation,
  useNavigate,
} from "react-router-dom";
import { AppShell } from "@/app/layout/AppShell";
import { RequireAuth } from "@/app/RequireAuth";
import { LoginPage } from "@/features/auth/LoginPage";
import { KanbanPage } from "@/features/crm/KanbanPage";
import { LeadFormPage } from "@/features/crm/LeadFormPage";
import { useMe } from "@/shared/api/hooks";

// Страницы загружаются отдельно: тяжёлые разделы не входят в стартовый
// пакет.
const AdminLayout = lazy(() =>
  import("@/features/admin/AdminLayout").then((m) => ({
    default: m.AdminLayout,
  })),
);
const SecurityPage = lazy(() =>
  import("@/features/admin/SecurityPage").then((m) => ({
    default: m.SecurityPage,
  })),
);
const UsersPage = lazy(() =>
  import("@/features/admin/UsersPage").then((m) => ({ default: m.UsersPage })),
);
const AccountantsPage = lazy(() =>
  import("@/features/admin/AccountantsPage").then((m) => ({ default: m.AccountantsPage })),
);
const CustomersPage = lazy(() =>
  import("@/features/customers/CustomersPage").then((m) => ({
    default: m.CustomersPage,
  })),
);
const LauncherPage = lazy(() =>
  import("@/features/launcher/LauncherPage").then((m) => ({
    default: m.LauncherPage,
  })),
);
const ShipmentFormPage = lazy(() =>
  import("@/features/shipments/ShipmentFormPage").then((m) => ({
    default: m.ShipmentFormPage,
  })),
);
const ShipmentsPage = lazy(() =>
  import("@/features/shipments/ShipmentsPage").then((m) => ({
    default: m.ShipmentsPage,
  })),
);
const AccountingPage = lazy(() =>
  import("@/features/accounting/AccountingPage").then((m) => ({
    default: m.AccountingPage,
  })),
);

function RouteFallback() {
  return (
    <div className="flex min-h-[40vh] items-center justify-center text-[13px] text-odoo-text-muted">
      Загрузка…
    </div>
  );
}

function AdminIndex() {
  return <Navigate to="users" replace />;
}

/**
 * Совместимый адрес прежнего явного входа в новую оболочку: после подтверждения
 * профиля перенаправляет в CRM, сохраняя фильтры адреса. Вид интерфейса для всех
 * пользователей теперь фиксирован; `board` остаётся только URL-фильтром, а
 * доступ по-прежнему определяют роль в `KanbanPage` и сервер.
 */
function Crm2Entry() {
  const location = useLocation();
  const navigate = useNavigate();
  const profile = useMe();
  const redirected = useRef(false);

  useEffect(() => {
    if (!profile.isSuccess || !profile.data || redirected.current) return;

    redirected.current = true;
    navigate({ pathname: "/crm", search: location.search, hash: location.hash }, { replace: true });
  }, [location.hash, location.search, navigate, profile.data, profile.isSuccess]);

  if (profile.isError) {
    return (
      <div className="flex min-h-screen items-center justify-center px-5 text-center text-sm">
        <div className="max-w-sm">
          <p role="alert" className="text-odoo-danger">
            Не удалось загрузить профиль. Повторите попытку позже.
          </p>
          <button
            type="button"
            className="mt-3 rounded-md border border-odoo-border bg-odoo-surface px-3 py-2 font-medium text-odoo-text hover:bg-odoo-surface-hover disabled:opacity-60"
            onClick={() => void profile.refetch()}
            disabled={profile.isFetching}
          >
            {profile.isFetching ? "Проверяем…" : "Повторить"}
          </button>
        </div>
      </div>
    );
  }

  return <RouteFallback />;
}

const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    path: "/",
    element: (
      <RequireAuth>
        <AppShell>
          <LauncherPage />
        </AppShell>
      </RequireAuth>
    ),
  },
  {
    path: "/crm",
    element: (
      <RequireAuth>
        <KanbanPage />
      </RequireAuth>
    ),
  },
  {
    path: "/crm2",
    element: (
      <RequireAuth>
        <Crm2Entry />
      </RequireAuth>
    ),
  },
  {
    path: "/crm/leads/:id",
    element: (
      <RequireAuth>
        <LeadFormPage />
      </RequireAuth>
    ),
  },
  {
    path: "/customers",
    element: (
      <RequireAuth>
        <CustomersPage />
      </RequireAuth>
    ),
  },
  {
    path: "/shipments",
    element: (
      <RequireAuth>
        <ShipmentsPage />
      </RequireAuth>
    ),
  },
  {
    path: "/shipments/:id",
    element: (
      <RequireAuth>
        <ShipmentFormPage />
      </RequireAuth>
    ),
  },
  {
    path: "/accounting",
    element: (
      <RequireAuth>
        <AccountingPage />
      </RequireAuth>
    ),
  },
  {
    path: "/admin",
    element: (
      <RequireAuth>
        <AdminLayout />
      </RequireAuth>
    ),
    children: [
      { index: true, element: <AdminIndex /> },
      { path: "users", element: <UsersPage /> },
      { path: "accountants", element: <AccountantsPage /> },
      { path: "security", element: <SecurityPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/" replace /> },
]);

/** Маршрутизатор данных также позволяет формам удерживать переход до
 *  автосохранения. */
export function AppRouter() {
  return (
    <Suspense fallback={<RouteFallback />}>
      <RouterProvider router={router} />
    </Suspense>
  );
}
