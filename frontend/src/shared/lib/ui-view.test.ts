import { createElement } from "react";
import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { E2eUiViewProvider, UiViewTestProvider, useUiView } from "./ui-view";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  document.documentElement.removeAttribute("data-ui");
  const testWindow = window as Window & {
    __CRM_E2E_UI_VIEW__?: "old" | "new";
    __CRM_E2E_UI_VIEW_READY__?: boolean;
  };
  delete testWindow.__CRM_E2E_UI_VIEW__;
  delete testWindow.__CRM_E2E_UI_VIEW_READY__;
});

describe("политика вида интерфейса", () => {
  it.each(["old", "new", "unknown", null])(
    "всегда включает новый вид независимо от сохранённого значения %s",
    (savedView) => {
      if (savedView !== null) localStorage.setItem("crm.ui.17.v1", savedView);

      const { result } = renderHook(() => useUiView());

      expect(result.current).toBe("new");
      expect(document.documentElement).toHaveAttribute("data-ui", "new");
      expect(localStorage.getItem("crm.ui.17.v1")).toBe(savedView);
    },
  );

  it("не читает и не записывает хранилище, поэтому его ошибки не меняют вид", () => {
    const getItem = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    const setItem = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });

    const { result } = renderHook(() => useUiView());

    expect(result.current).toBe("new");
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    expect(getItem).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("сохраняет тестовую возможность проверить legacy-разметку без продуктового переключателя", () => {
    const { result } = renderHook(() => useUiView(), {
      wrapper: ({ children }) => createElement(UiViewTestProvider, { view: "old", children }),
    });

    expect(result.current).toBe("old");
    expect(document.documentElement).toHaveAttribute("data-ui", "old");
  });

  it("предоставляет браузерным тестам отдельный переключатель legacy/new", () => {
    const testWindow = window as Window & { __CRM_E2E_UI_VIEW__?: "old" | "new" };
    testWindow.__CRM_E2E_UI_VIEW__ = "old";
    const { result } = renderHook(() => useUiView(), {
      wrapper: ({ children }) => createElement(E2eUiViewProvider, { children }),
    });

    expect(result.current).toBe("old");
    expect(document.documentElement).toHaveAttribute("data-ui", "old");

    act(() => {
      testWindow.__CRM_E2E_UI_VIEW__ = "new";
      window.dispatchEvent(new Event("crm:e2e-ui-view-change"));
    });

    expect(result.current).toBe("new");
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
  });
});
