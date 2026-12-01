import {
  createContext,
  createElement,
  useContext,
  useLayoutEffect,
  useState,
  type ReactNode,
} from "react";

export type UiView = "old" | "new";

const DEFAULT_VIEW: UiView = "new";
const UiViewTestContext = createContext<UiView>(DEFAULT_VIEW);
const E2E_UI_VIEW_EVENT = "crm:e2e-ui-view-change";
const E2E_UI_VIEW_GLOBAL = "__CRM_E2E_UI_VIEW__";
const E2E_UI_VIEW_READY_GLOBAL = "__CRM_E2E_UI_VIEW_READY__";

function readE2eUiView(): UiView {
  return (window as Window & { __CRM_E2E_UI_VIEW__?: UiView })[E2E_UI_VIEW_GLOBAL] === "old"
    ? "old"
    : "new";
}

/** Playwright-only override, mounted only by the Vite `e2e` mode entry point. */
export function E2eUiViewProvider({ children }: { children: ReactNode }) {
  const [view, setView] = useState<UiView>(readE2eUiView);

  useLayoutEffect(() => {
    const testWindow = window as Window & {
      __CRM_E2E_UI_VIEW_READY__?: boolean;
    };
    const syncView = () => setView(readE2eUiView());
    window.addEventListener(E2E_UI_VIEW_EVENT, syncView);
    testWindow[E2E_UI_VIEW_READY_GLOBAL] = true;

    return () => {
      window.removeEventListener(E2E_UI_VIEW_EVENT, syncView);
      delete testWindow[E2E_UI_VIEW_READY_GLOBAL];
    };
  }, []);

  useLayoutEffect(() => {
    const root = document.documentElement;
    root.dataset.ui = view;
    return () => {
      if (root.dataset.ui === view) root.removeAttribute("data-ui");
    };
  }, [view]);

  return createElement(UiViewTestContext.Provider, { value: view }, children);
}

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
