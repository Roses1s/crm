import { Lock } from "lucide-react";
import { Link } from "react-router-dom";

import { StarRating } from "@/features/crm/board/StarRating";
import { ownerInitials, ownerLabel } from "@/shared/lib/owner";
import { NewViewAvatar, NewViewBadge, NewViewTable } from "@/shared/ui/new-view-primitives";
import { TagChip } from "@/shared/ui/tag-chip";
import type { Customer } from "@/shared/types";

import { companyInitials } from "./customer-display";

/** Таблица использует тот же ответ useCustomers, что и плитки. */
export function CustomerTable({ customers }: { customers: Customer[] }) {
  /* eslint-disable jsx-a11y/no-noninteractive-tabindex -- This labelled scroll region is keyboard-navigable. */
  return (
    <div
      className="crm-customers-table-wrap"
      role="region"
      aria-label="Таблица клиентов"
      tabIndex={0}
    >
      <NewViewTable className="crm-customers-table">
        <caption className="sr-only">Клиенты</caption>
        <thead>
          <tr>
            <th scope="col">Клиент</th>
            <th scope="col">ИНН</th>
            <th scope="col">Продавец</th>
            <th scope="col">Этап</th>
            <th scope="col">Статус</th>
            <th scope="col">Теги</th>
            <th scope="col">Приоритет</th>
          </tr>
        </thead>
        <tbody>
          {customers.map((customer) => {
            const seller = ownerLabel(customer);
            const companyName = customer.can_open ? (
              <Link to={`/crm/leads/${customer.id}`} className="crm-customers-table__company-link">
                {customer.name}
              </Link>
            ) : (
              <span className="crm-customers-table__company-name">{customer.name}</span>
            );

            return (
              <tr key={customer.id}>
                <td className="crm-customers-table__company-cell">
                  <div className="crm-customers-table__company">
                    <span
                      className={`crm-customers-table__mark${customer.is_archived ? " is-lost" : ""}`}
                      aria-hidden="true"
                    >
                      {companyInitials(customer.name)}
                    </span>
                    <span className="crm-customers-table__company-copy">
                      {companyName}
                      {!customer.can_open && (
                        <Lock
                          className="crm-customers-table__lock"
                          aria-label="Доступ к карточке закрыт"
                        />
                      )}
                    </span>
                  </div>
                </td>
                <td className="crm-customers-table__inn">{customer.inn}</td>
                <td>
                  {seller ? (
                    <span className="crm-customers-table__seller">
                      <NewViewAvatar initials={ownerInitials(customer)} size="context" />
                      <span>{seller}</span>
                    </span>
                  ) : (
                    <span className="crm-customers-table__unassigned">Не назначен</span>
                  )}
                </td>
                <td className="crm-customers-table__stage">
                  {customer.can_open ? customer.stage_name || "—" : "—"}
                </td>
                <td>
                  <span className="crm-customers-table__status">
                    {customer.is_archived ? (
                      <>
                        <NewViewBadge tone="danger">Проигрыш</NewViewBadge>
                        {customer.can_open && customer.loss_reason_name && (
                          <span className="crm-customers-table__loss-reason">
                            {customer.loss_reason_name}
                          </span>
                        )}
                      </>
                    ) : (
                      <NewViewBadge tone="neutral">Активный</NewViewBadge>
                    )}
                  </span>
                </td>
                <td className="crm-customers-table__tags">
                  {customer.can_open && customer.tags.length > 0 ? (
                    <span className="crm-customers-table__tag-list">
                      {customer.tags.map((tag) => (
                        <TagChip
                          key={tag.id}
                          name={tag.name}
                          color={tag.color}
                          maxWidthClassName="max-w-[140px]"
                        />
                      ))}
                    </span>
                  ) : (
                    <span className="crm-customers-table__muted">—</span>
                  )}
                </td>
                <td className="crm-customers-table__priority">
                  {customer.can_open && typeof customer.priority === "number" ? (
                    <StarRating value={customer.priority} newView />
                  ) : (
                    <span className="crm-customers-table__muted">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </NewViewTable>
    </div>
  );
}
