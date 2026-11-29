import { useState } from "react";

/** Приоритет лида звёздами; карточка нового вида дополнительно гасит начало DnD на кнопке. */
export function StarRating({
  value,
  onChange,
  newView = false,
  preventDrag = false,
}: {
  value: number;
  onChange?: (n: number) => void;
  newView?: boolean;
  preventDrag?: boolean;
}) {
  const [preview, setPreview] = useState<number | null>(null);
  const displayedValue = preview ?? value;

  return (
    <span
      className={`crm-star-rating text-[15px] leading-none tracking-tight${newView ? " crm-star-rating--new" : ""}`}
      aria-label={`Приоритет: ${value} из 3`}
      onMouseLeave={onChange ? () => setPreview(null) : undefined}
    >
      {[1, 2, 3].map((n) =>
        onChange ? (
          <button
            key={n}
            type="button"
            className={`crm-star-rating__button px-px ${displayedValue >= n ? "text-odoo-warning" : "text-odoo-text-muted"}`}
            data-selected={displayedValue >= n ? "true" : "false"}
            aria-label={`Приоритет ${n}`}
            onPointerDown={preventDrag ? (event) => event.stopPropagation() : undefined}
            onKeyDown={preventDrag ? (event) => event.stopPropagation() : undefined}
            onMouseEnter={() => setPreview(n)}
            onFocus={() => setPreview(n)}
            onBlur={() => setPreview(null)}
            onClick={(e) => {
              e.preventDefault();
              e.stopPropagation();
              setPreview(null);
              onChange(value === n ? 0 : n);
            }}
          >
            {displayedValue >= n ? "★" : "☆"}
          </button>
        ) : (
          <span
            key={n}
            className={`px-px ${value >= n ? "text-odoo-warning" : "text-odoo-text-muted"}`}
            data-selected={value >= n ? "true" : "false"}
            aria-hidden="true"
          >
            {value >= n ? "★" : "☆"}
          </span>
        ),
      )}
    </span>
  );
}
