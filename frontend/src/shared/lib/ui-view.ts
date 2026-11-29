import { useCallback, useLayoutEffect, useSyncExternalStore } from "react";

export type UiView = "old" | "new";
export type SetUiView = (view: UiView) => void;

const DEFAULT_VIEW: UiView = "old";
const STORAGE_KEY_PREFIX = "crm.ui.";
const STORAGE_KEY_SUFFIX = ".v1";
const listeners = new Set<() => void>();
const failedWrites = new Set<number>();
let listeningForStorage = false;

function isUserId(userId: number | undefined): userId is number {
  return Number.isSafeInteger(userId) && (userId ?? 0) > 0;
}

export function uiViewStorageKey(userId: number): string {
  return `${STORAGE_KEY_PREFIX}${userId}${STORAGE_KEY_SUFFIX}`;
}

function isUiViewStorageKey(key: string): boolean {
  return /^crm\.ui\.\d+\.v1$/.test(key);
}

/** Повреждённое значение, отсутствие пользователя и ошибки хранилища безопасно дают старый вид. */
export function readUiView(userId: number | undefined): UiView {
  if (!isUserId(userId) || typeof window === "undefined" || failedWrites.has(userId)) {
    return DEFAULT_VIEW;
  }

  try {
    return window.localStorage.getItem(uiViewStorageKey(userId)) === "new" ? "new" : DEFAULT_VIEW;
  } catch {
    return DEFAULT_VIEW;
  }
}

function notifyListeners() {
  listeners.forEach((listener) => listener());
}

function handleStorage(event: StorageEvent) {
  if (event.key === null || isUiViewStorageKey(event.key)) notifyListeners();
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

/** Запись неудачна — немедленно остаёмся в безопасном старом виде. */
export function writeUiView(userId: number | undefined, next: UiView): void {
  if (!isUserId(userId) || (next !== "old" && next !== "new")) return;

  try {
    window.localStorage.setItem(uiViewStorageKey(userId), next);
    failedWrites.delete(userId);
  } catch {
    failedWrites.add(userId);
  }
  notifyListeners();
}

/** Хранит только оформление; изменение документа не перерисовывает страницы и их контроллеры. */
export function useUiView(userId: number | undefined): readonly [UiView, SetUiView] {
  const view = useSyncExternalStore(
    subscribe,
    () => readUiView(userId),
    () => DEFAULT_VIEW,
  );

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.ui = view;
    return () => {
      if (root.dataset.ui === view) root.removeAttribute("data-ui");
    };
  }, [view]);

  const setView = useCallback<SetUiView>((next) => writeUiView(userId, next), [userId]);
  return [view, setView] as const;
}
