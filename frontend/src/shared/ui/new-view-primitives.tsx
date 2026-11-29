import type { HTMLAttributes, ReactNode, TableHTMLAttributes } from "react";

import { cn } from "@/shared/lib/cn";

export type NewViewTone = "neutral" | "success" | "warning" | "danger" | "info";
export type NewViewAvatarSize = "xs" | "sm" | "md" | "lg" | "xl" | "table" | "context";

export function NewViewTable({ className, ...props }: TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("nv-table", className)} {...props} />;
}

export function NewViewAvatar({
  initials,
  className,
  ...props
}: Omit<HTMLAttributes<HTMLSpanElement>, "children"> & {
  initials: string;
  size?: NewViewAvatarSize;
}) {
  const accessible = Boolean(props["aria-label"]);
  const { size = "md", ...attributes } = props;

  return (
    <span
      {...attributes}
      role={accessible ? "img" : undefined}
      aria-hidden={accessible ? undefined : true}
      data-size={size}
      className={cn("nv-avatar", `nv-avatar--${size}`, className)}
    >
      {initials}
    </span>
  );
}

export function NewViewBadge({
  tone = "neutral",
  children,
  className,
}: {
  tone?: NewViewTone;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn("nv-badge", `nv-badge--${tone}`, className)} data-tone={tone}>
      {children}
    </span>
  );
}

export function NewViewEmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon?: ReactNode;
  title: string;
  description?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="nv-empty" role="status">
      {icon && (
        <span className="nv-empty__icon" aria-hidden="true">
          {icon}
        </span>
      )}
      <h2 className="nv-empty__title">{title}</h2>
      {description && <p className="nv-empty__text">{description}</p>}
      {action && <div className="nv-empty__action">{action}</div>}
    </div>
  );
}

export function NewViewAlert({
  tone = "danger",
  role = "alert",
  children,
  className,
}: {
  tone?: NewViewTone;
  role?: "alert" | "status";
  children: ReactNode;
  className?: string;
}) {
  return (
    <div role={role} className={cn("nv-alert", `nv-alert--${tone}`, className)} data-tone={tone}>
      {children}
    </div>
  );
}
