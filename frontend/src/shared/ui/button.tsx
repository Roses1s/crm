import { cn } from "@/shared/lib/cn";
import type { ButtonHTMLAttributes } from "react";

type Variant = "primary" | "secondary" | "danger" | "ghost" | "success" | "info";
type ButtonState = "idle" | "pending" | "error";
type ButtonSize = "sm" | "md" | "lg" | "icon" | "pager";

export function Button({
  className,
  variant = "primary",
  size = "md",
  state = "idle",
  ...props
}: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "size"> & {
  variant?: Variant;
  size?: ButtonSize;
  /** Только внешний вид; выполнение действия и блокировку по-прежнему задаёт вызывающий экран. */
  state?: ButtonState;
}) {
  const styles: Record<Variant, string> = {
    primary: "bg-odoo-primary text-white hover:bg-odoo-primary-hover",
    secondary: "bg-odoo-surface text-odoo-text border border-odoo-border hover:bg-odoo-bg",
    danger: "bg-odoo-danger text-white hover:opacity-90",
    ghost: "text-odoo-text-muted hover:text-odoo-text hover:bg-odoo-bg",
    success: "bg-odoo-success text-white hover:opacity-90",
    info: "bg-odoo-info text-white hover:opacity-90",
  };
  return (
    <button
      data-nv-variant={variant}
      data-nv-size={size}
      data-nv-state={state === "idle" ? undefined : state}
      aria-busy={state === "pending" ? true : undefined}
      className={cn(
        "nv-button rounded-[4px] px-4 py-1.5 text-sm font-medium transition-colors duration-150 disabled:cursor-not-allowed disabled:pointer-events-none disabled:opacity-50",
        styles[variant],
        className,
      )}
      {...props}
    />
  );
}
