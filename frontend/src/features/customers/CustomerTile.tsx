import { Lock } from "lucide-react";
import { Link } from "react-router-dom";

import { StarRating } from "@/features/crm/board/StarRating";
import { ownerInitials, ownerLabel } from "@/shared/lib/owner";
import { NewViewAvatar } from "@/shared/ui/new-view-primitives";
import { TagChip } from "@/shared/ui/tag-chip";
import type { Customer } from "@/shared/types";

import { companyInitials } from "./customer-display";

/**
 * Плитка клиента — аналог карточки контакта в Odoo Contacts.
 *
 * `can_open` единолично определяет ссылку и доступные сведения. Параметр
 * `newView` меняет только оформление; прежний вид остаётся без изменений.
 */
export function CustomerTile({
  customer,
  newView = false,
}: {
  customer: Customer;
  newView?: boolean;
}) {
  const seller = ownerLabel(customer);
  const body = (
    <div
      className={`flex h-full flex-col gap-2 rounded-[6px] border border-odoo-border-light bg-odoo-surface p-3 transition-colors ${
        customer.can_open ? "hover:border-odoo-border hover:bg-odoo-surface-hover" : "opacity-80"
      }${newView ? ` crm-customer-tile--new${customer.can_open ? "" : " is-locked"}` : ""}`}
    >
      <div className={`flex items-start gap-2.5${newView ? " crm-customer-tile__head--new" : ""}`}>
        <span
          className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-[6px] text-[13px] font-semibold text-white ${
            customer.is_archived ? "bg-odoo-text-light" : "bg-odoo-secondary"
          }${newView ? ` crm-customer-tile__mark--new${customer.is_archived ? " is-lost" : ""}` : ""}`}
          aria-hidden="true"
        >
          {companyInitials(customer.name)}
        </span>
        <div className={`min-w-0 flex-1${newView ? " crm-customer-tile__title--new" : ""}`}>
          <h3
            className={`truncate text-[13px] font-semibold leading-[17px] text-odoo-text${newView ? " crm-customer-tile__name--new" : ""}`}
            title={customer.name}
          >
            {customer.name}
          </h3>
          <p
            className={`truncate text-[12px] leading-4 text-odoo-text-muted${newView ? " crm-customer-tile__inn--new" : ""}`}
          >
            ИНН {customer.inn}
          </p>
        </div>
        {!customer.can_open && (
          <Lock
            className={`mt-0.5 h-3.5 w-3.5 shrink-0 text-odoo-text-light${newView ? " crm-customer-tile__lock--new" : ""}`}
            aria-label={newView ? "Доступ к карточке закрыт" : "Доступна только базовая информация"}
          />
        )}
      </div>

      {customer.is_archived && (
        <div
          className={`flex flex-wrap items-center gap-1${newView ? " crm-customer-tile__loss--new" : ""}`}
        >
          <span
            className={`inline-block rounded-sm bg-odoo-danger/10 px-1.5 py-0.5 text-[10px] font-medium text-odoo-danger${newView ? " crm-customer-tile__loss-badge--new" : ""}`}
          >
            Проигрыш
          </span>
          {customer.can_open && customer.loss_reason_name && (
            <span
              className={`truncate text-[11px] text-odoo-text-muted${newView ? " crm-customer-tile__loss-reason--new" : ""}`}
              title={customer.loss_reason_name}
            >
              {customer.loss_reason_name}
            </span>
          )}
        </div>
      )}

      {newView && customer.can_open && customer.stage_name && (
        <span className="crm-customer-tile__stage--new">{customer.stage_name}</span>
      )}

      {customer.can_open && customer.tags.length > 0 && (
        <div
          className={`flex flex-wrap gap-1${newView ? " crm-customer-tile__tags--new" : " overflow-hidden"}`}
        >
          {customer.tags.map((tag) => (
            <TagChip
              key={tag.id}
              name={tag.name}
              color={tag.color}
              maxWidthClassName="max-w-[120px]"
            />
          ))}
        </div>
      )}

      <div
        className={`mt-auto flex items-end justify-between gap-2 pt-1${newView ? " crm-customer-tile__footer--new" : ""}`}
      >
        {newView ? (
          <span className="crm-customer-tile__seller--new" title={seller || "Не назначен"}>
            {seller && <NewViewAvatar initials={ownerInitials(customer)} size="xs" />}
            <span className="crm-customer-tile__seller-name--new">{seller || "Не назначен"}</span>
          </span>
        ) : (
          <span className="flex min-w-0 items-center gap-1.5" title={seller || "Не назначен"}>
            <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-sm bg-odoo-primary text-[9px] font-semibold text-white">
              {ownerInitials(customer)}
            </span>
            <span className="truncate text-[12px] text-odoo-text-muted">
              {seller || "Не назначен"}
            </span>
          </span>
        )}
        {customer.can_open && typeof customer.priority === "number" && (
          <StarRating value={customer.priority} newView={newView} />
        )}
      </div>
    </div>
  );

  if (!customer.can_open) {
    return (
      <div
        className={`block h-full cursor-default${newView ? " crm-customer-tile-link--new is-locked" : ""}`}
        title={
          newView ? undefined : "Активный лид коллеги — доступны только название, ИНН и продавец"
        }
      >
        {body}
      </div>
    );
  }

  return (
    <Link
      to={`/crm/leads/${customer.id}`}
      className={`block h-full${newView ? " crm-customer-tile-link--new" : ""}`}
    >
      {body}
    </Link>
  );
}
