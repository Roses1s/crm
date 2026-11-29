import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { readUiView, uiViewStorageKey, writeUiView } from "./ui-view";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  writeUiView(22, "old");
  localStorage.clear();
});

describe("предпочтение вида интерфейса", () => {
  it("по умолчанию выбирает старый вид и хранит настройку под версией пользователя", () => {
    expect(uiViewStorageKey(17)).toBe("crm.ui.17.v1");
    expect(readUiView(17)).toBe("old");

    writeUiView(17, "new");

    expect(localStorage.getItem("crm.ui.17.v1")).toBe("new");
    expect(readUiView(17)).toBe("new");
  });

  it("не переносит выбор одного пользователя на другого", () => {
    writeUiView(17, "new");

    expect(readUiView(17)).toBe("new");
    expect(readUiView(18)).toBe("old");
  });

  it("неизвестное значение и отсутствие пользователя безопасно возвращают старый вид", () => {
    localStorage.setItem("crm.ui.17.v1", "future-theme");

    expect(readUiView(17)).toBe("old");
    expect(readUiView(undefined)).toBe("old");
    expect(readUiView(0)).toBe("old");
    expect(readUiView(1.5)).toBe("old");
  });

  it("при ошибке чтения или записи не включает новый вид", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    expect(readUiView(21)).toBe("old");

    vi.restoreAllMocks();
    localStorage.setItem("crm.ui.22.v1", "new");
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });

    writeUiView(22, "old");
    expect(readUiView(22)).toBe("old");
  });
});
