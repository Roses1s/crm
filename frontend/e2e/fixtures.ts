import { expect, test as base } from "@playwright/test";
import { installE2eUiViewHarness, setE2eUiView } from "./helpers/ui-view";

/** Browser specs run with the dedicated Vite `e2e` mode. */
export const test = base.extend({
  page: async ({ page }, use) => {
    await installE2eUiViewHarness(page);
    // Playwright's fixture callback is named `use`; this is not a React hook.
    // eslint-disable-next-line react-hooks/rules-of-hooks
    await use(page);
  },
});

export { expect, setE2eUiView };
export type { UiView } from "./helpers/ui-view";
export type { Locator, Page, Request, Response, Route, TestInfo } from "@playwright/test";
