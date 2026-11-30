import { useCallback, useSyncExternalStore } from "react";

export type CustomerLayout = "tiles" | "table";
export type SetCustomerLayout = (layout: CustomerLayout) => void;

const DEFAULT_LAYOUT: CustomerLayout = "tiles";
const STORAGE_KEY_PREFIX = "crm.customers.layout.";
const STORAGE_KEY_SUFFIX = ".v1";
const listeners = new Set<() => void>();
const failedWrites = new Set<number>();
let listeningForStorage = false;

function isUserId(userId: number | undefined): userId is number {
  return Number.isSafeInteger(userId) && (userId ?? 0) > 0;
}

export function customerLayoutStorageKey(userId: number): string {
  return `${STORAGE_KEY_PREFIX}${userId}${STORAGE_KEY_SUFFIX}`;
}

function isCustomerLayoutStorageKey(key: string): boolean {
  return /^crm\.customers\.layout\.\d+\.v1$/.test(key);
}

/** Отсутствующая или повреждённая настройка безопасно выбирает плитки. */
export function readCustomerLayout(userId: number | undefined): CustomerLayout {
  if (!isUserId(userId) || typeof window === "undefined" || failedWrites.has(userId)) {
    return DEFAULT_LAYOUT;
  }

  try {
    return window.localStorage.getItem(customerLayoutStorageKey(userId)) === "table"
      ? "table"
      : DEFAULT_LAYOUT;
  } catch {
    return DEFAULT_LAYOUT;
  }
}

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function handleStorage(event: StorageEvent) {
  if (event.key === null || isCustomerLayoutStorageKey(event.key)) notifyListeners();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  if (!listeningForStorage && typeof window !== "undefined") {
    window.addEventListener("storage", handleStorage);
    listeningForStorage = true;
  }

  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && listeningForStorage && typeof window !== "undefined") {
      window.removeEventListener("storage", handleStorage);
      listeningForStorage = false;
    }
  };
}

/** Хранит только раскладку клиента, отдельно от режима интерфейса и URL-фильтров. */
export function writeCustomerLayout(userId: number | undefined, next: CustomerLayout): void {
  if (!isUserId(userId) || (next !== "tiles" && next !== "table")) return;

  try {
    window.localStorage.setItem(customerLayoutStorageKey(userId), next);
    failedWrites.delete(userId);
  } catch {
    failedWrites.add(userId);
  }
  notifyListeners();
}

export function useCustomerLayout(
  userId: number | undefined,
): readonly [CustomerLayout, SetCustomerLayout] {
  const layout = useSyncExternalStore(
    subscribe,
    () => readCustomerLayout(userId),
    () => DEFAULT_LAYOUT,
  );

  const setLayout = useCallback<SetCustomerLayout>(
    (next) => writeCustomerLayout(userId, next),
    [userId],
  );
  return [layout, setLayout] as const;
}
