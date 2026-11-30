import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  customerLayoutStorageKey,
  readCustomerLayout,
  writeCustomerLayout,
} from "./customer-layout";

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.restoreAllMocks();
  writeCustomerLayout(22, "tiles");
  localStorage.clear();
});

describe("предпочтение раскладки клиентов", () => {
  it("по умолчанию выбирает плитки и хранит выбор отдельно под номером пользователя", () => {
    expect(customerLayoutStorageKey(17)).toBe("crm.customers.layout.17.v1");
    expect(readCustomerLayout(17)).toBe("tiles");

    writeCustomerLayout(17, "table");

    expect(localStorage.getItem("crm.customers.layout.17.v1")).toBe("table");
    expect(readCustomerLayout(17)).toBe("table");
    expect(localStorage.getItem("crm.ui.17.v1")).toBeNull();
  });

  it("не переносит настройку одного пользователя на другого", () => {
    writeCustomerLayout(17, "table");

    expect(readCustomerLayout(17)).toBe("table");
    expect(readCustomerLayout(18)).toBe("tiles");
  });

  it("неизвестное значение и отсутствие пользователя безопасно выбирают плитки", () => {
    localStorage.setItem("crm.customers.layout.17.v1", "cards-v2");

    expect(readCustomerLayout(17)).toBe("tiles");
    expect(readCustomerLayout(undefined)).toBe("tiles");
    expect(readCustomerLayout(0)).toBe("tiles");
    expect(readCustomerLayout(1.5)).toBe("tiles");
  });

  it("при ошибке чтения или записи не включает раскладку таблицы", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });
    expect(readCustomerLayout(21)).toBe("tiles");

    vi.restoreAllMocks();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("Storage is disabled", "SecurityError");
    });

    writeCustomerLayout(22, "table");
    expect(readCustomerLayout(22)).toBe("tiles");
  });
});
