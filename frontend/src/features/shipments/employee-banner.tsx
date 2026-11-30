import { X } from "lucide-react";

import { useUsers } from "@/shared/api/hooks";
import { NewViewAvatar } from "@/shared/ui/new-view-primitives";

/**
 * Плашка «заявки сотрудника» — как плашка чужой доски у лидов. Без неё
 * легко забыть, что в списке отфильтрованы заявки одного человека, а
 * не все.
 */
export function EmployeeBanner({
  userId,
  onLeave,
  newView = false,
}: {
  userId: number;
  onLeave: () => void;
  newView?: boolean;
}) {
  const { data: users = [] } = useUsers();
  const current = users.find((u) => u.id === userId);
  if (!current) return null;

  const initials =
    `${current.first_name[0] ?? ""}${current.last_name[0] ?? ""}`.toUpperCase() || "—";

  return (
    <div
      className={`flex items-center gap-2 border-b border-odoo-border-light bg-odoo-surface px-3 py-1.5${newView ? " crm-shipments-employee-banner--new" : ""}`}
      role="status"
    >
      {newView && <NewViewAvatar initials={initials} size="context" />}
      <span
        className={`rounded-[3px] bg-odoo-accent-soft px-2 py-0.5 text-[12px] font-medium text-odoo-action${newView ? " crm-shipments-employee-banner__label" : ""}`}
      >
        Заявки сотрудника: {`${current.last_name} ${current.first_name}`.trim() || current.email}
      </span>
      <button
        type="button"
        onClick={onLeave}
        className={`inline-flex items-center gap-1 text-[12px] text-odoo-text-muted hover:text-odoo-text${newView ? " crm-shipments-employee-banner__leave" : ""}`}
      >
        <X className="h-3.5 w-3.5" /> показать все
      </button>
    </div>
  );
}
