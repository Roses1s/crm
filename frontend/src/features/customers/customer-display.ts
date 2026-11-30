/** Две буквы названия компании для её монограммы (не аватар ответственного). */
export function companyInitials(name: string): string {
  const cleaned = name.replace(/[«»"']/g, "").trim();
  return cleaned.slice(0, 2).toUpperCase() || "—";
}
