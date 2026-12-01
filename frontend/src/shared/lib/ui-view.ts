import { createContext, createElement, useContext, useLayoutEffect, type ReactNode } from "react";

export type UiView = "old" | "new";

const DEFAULT_VIEW: UiView = "new";
const UiViewTestContext = createContext<UiView>(DEFAULT_VIEW);

/**
 * Test-only override for exercising retained legacy page markup. The app router
 * never mounts this provider; production users always receive the new view.
 */
export function UiViewTestProvider({ view, children }: { view: UiView; children: ReactNode }) {
  return createElement(UiViewTestContext.Provider, { value: view }, children);
}

/** The new view is a fixed product policy; no browser storage is read. */
export function useUiView(): UiView {
  const view = useContext(UiViewTestContext);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.ui = view;
    return () => {
      if (root.dataset.ui === view) root.removeAttribute("data-ui");
    };
  }, [view]);

  return view;
}
