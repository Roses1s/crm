import { expect, type Page } from "@playwright/test";

export type UiView = "old" | "new";

const TEST_VIEW_SESSION_KEY = "crm.e2e.ui-view";
const TEST_VIEW_GLOBAL_KEY = "__CRM_E2E_UI_VIEW__";
const TEST_VIEW_READY_GLOBAL_KEY = "__CRM_E2E_UI_VIEW_READY__";
const TEST_VIEW_CHANGE_EVENT = "crm:e2e-ui-view-change";

/** Enables the initial new view override for the browser-test-only Vite mode. */
export async function installE2eUiViewHarness(page: Page): Promise<void> {
  await page.addInitScript(
    ({ sessionKey, globalKey }) => {
      let view = "new";
      try {
        const savedView = window.sessionStorage.getItem(sessionKey);
        if (savedView === "old" || savedView === "new") view = savedView;
      } catch {
        // The browser test defaults to the product view if session storage is blocked.
      }
      (window as unknown as Record<string, unknown>)[globalKey] = view;
    },
    { sessionKey: TEST_VIEW_SESSION_KEY, globalKey: TEST_VIEW_GLOBAL_KEY },
  );
}

/** Selects a view through the test-only provider; no product preference or switch is used. */
export async function setE2eUiView(page: Page, view: UiView): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(
        (readyKey) => (window as unknown as Record<string, unknown>)[readyKey] === true,
        TEST_VIEW_READY_GLOBAL_KEY,
      ),
    )
    .toBe(true);

  await page.evaluate(
    ({ selectedView, sessionKey, globalKey, changeEvent }) => {
      try {
        window.sessionStorage.setItem(sessionKey, selectedView);
      } catch {
        // The global override still selects the view in this browser tab.
      }
      (window as unknown as Record<string, unknown>)[globalKey] = selectedView;
      window.dispatchEvent(new Event(changeEvent));
    },
    {
      selectedView: view,
      sessionKey: TEST_VIEW_SESSION_KEY,
      globalKey: TEST_VIEW_GLOBAL_KEY,
      changeEvent: TEST_VIEW_CHANGE_EVENT,
    },
  );
  await expect(page.locator("html")).toHaveAttribute("data-ui", view);
}
