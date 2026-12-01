/**
 * Сценарий «список заявок».
 *
 * Как и в других сценарных тестах, подменяется только сеть: страница делает
 * настоящие запросы, строит таблицу и меняет отбор по этапу через адрес.
 */

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes, useLocation } from "react-router-dom";
import { afterEach, describe, expect, it } from "vitest";

import { ShipmentsPage } from "@/features/shipments/ShipmentsPage";
import { clearTokens, setAccessToken } from "@/shared/api/auth";
import { page, startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders, setTestUiView } from "@/test/utils";

const ME = {
  id: 1,
  email: "manager@crmdetroid.ru",
  first_name: "Мария",
  last_name: "Петрова",
  role: "manager" as const,
  is_active: true,
};

const ADMIN = {
  id: 99,
  email: "admin@crmdetroid.ru",
  first_name: "Анна",
  last_name: "Смирнова",
  role: "admin" as const,
  is_active: true,
};

const USERS = [
  {
    id: 2,
    email: "kuznetsov@crmdetroid.ru",
    first_name: "Денис",
    last_name: "Кузнецов",
    role: "manager" as const,
    is_active: true,
  },
];

const SHIPMENTS = [
  {
    id: 101,
    number: "101",
    lead_id: 10,
    lead_name: "ООО Ромашка",
    seller_name: "Мария Петрова",
    status: "new",
    route: "Москва — Казань",
    carrier_name: "ИП Сидоров",
    tags: [],
    created_at: "2026-09-30T10:00:00+03:00",
    margin: "1500.00",
    customer_total: "122000.00",
  },
];

const TOTALS = {
  margin: "1500.00",
  customer_total: "122000.00",
};

const UI_VIEWS = ["old", "new"] as const;
type UiView = (typeof UI_VIEWS)[number];

function selectUiView(view: UiView) {
  setTestUiView(view);
}

function RouteSearch() {
  const location = useLocation();
  return <span data-testid="route-search">{location.search}</span>;
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((complete) => {
    resolve = complete;
  });
  return { promise, resolve };
}

function shipmentWithAmount(id: number, margin: string | null, customerTotal: string | null) {
  return {
    ...SHIPMENTS[0],
    id,
    number: `S-${String(id).padStart(3, "0")}`,
    lead_id: id,
    lead_name: `Тестовый клиент ${id}`,
    status: "loaded",
    margin,
    customer_total: customerTotal,
  };
}

/**
 * Ожидаемые строки денег считаем той же локалью, что и прод, но с одной
 * поправкой: toLocaleString("ru-RU") ставит между разрядами НЕразрывный
 * пробел (U+00A0), а testing-library при сравнении сворачивает пробелы в
 * тексте элемента до обычного. Поэтому в ожидании заменяем его на обычный.
 */
function formatMoney(value: number): string {
  return value
    .toLocaleString("ru-RU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })
    .replace(/\u00A0/g, " ");
}

let server: FakeServer | undefined;

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.clear();
  document.documentElement.removeAttribute("data-ui");
});

describe("Сценарий: список заявок", () => {
  it.each(UI_VIEWS)("показывает заявку с клиентом и серверными итогами (%s вид)", async (view) => {
    selectUiView(view);
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { ...page(SHIPMENTS), totals: TOTALS } },
    ]);

    const { container } = renderWithProviders(
      <Routes>
        <Route path="/shipments" element={<ShipmentsPage />} />
        <Route path="/shipments/:id" element={<div>Карточка заявки открыта</div>} />
      </Routes>,
      { route: "/shipments" },
    );

    expect(await screen.findByText("ООО Ромашка", undefined, { timeout: 5000 })).toBeVisible();
    expect(screen.getByText("ИП Сидоров")).toBeVisible();
    // Номер — настоящая ссылка (можно открыть в новой вкладке, скопировать
    // адрес и т.д.), а не просто текст с обработчиком клика.
    const link = screen.getByRole("link", { name: "101" });
    expect(link).toHaveAttribute("href", "/shipments/101");
    expect(container.querySelectorAll("thead th")).toHaveLength(8);
    if (view === "new") {
      expect(screen.getByText("Москва — Казань")).toBeVisible();
      expect(screen.getByText("Новая")).toHaveClass("nv-badge");
      expect(container.querySelector(".crm-shipments-table__seller .nv-avatar")).toHaveClass(
        "nv-avatar--context",
      );
    }

    // Маржа и «Всего» приходят с сервера готовыми — фронтенд только
    // форматирует. Каждая сумма видна дважды: в строке заявки и в «Итого».
    // Суммы «без НДС» на экране нет — владелец попросил убрать.
    expect(screen.getAllByText(formatMoney(1500))).toHaveLength(2);
    expect(screen.getAllByText(formatMoney(122000))).toHaveLength(2);
    expect(screen.queryByText(/без НДС/)).not.toBeInTheDocument();
    expect(screen.getByText("Итого")).toBeVisible();

    // Но и вся строка кликабельна — клик по любой другой ячейке тоже ведёт
    // на карточку заявки.
    const user = userEvent.setup();
    await user.click(screen.getByText("ООО Ромашка"));
    expect(await screen.findByText("Карточка заявки открыта")).toBeVisible();
  });

  it("пустой ответ сервера в legacy-списке -> понятная надпись вместо пустой таблицы", async () => {
    selectUiView("old");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      {
        path: "/shipments",
        response: { ...page([]), totals: { margin: "0.00", customer_total: "0.00" } },
      },
    ]);

    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });

    expect(await screen.findByText("Заявок нет.", undefined, { timeout: 5000 })).toBeVisible();
  });

  it("новый вид показывает отдельное пустое состояние без пустой строки таблицы", async () => {
    selectUiView("new");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      {
        path: "/shipments",
        response: { ...page([]), totals: { margin: "0.00", customer_total: "0.00" } },
      },
    ]);

    const { container } = renderWithProviders(<ShipmentsPage />, { route: "/shipments" });

    expect(await screen.findByRole("heading", { name: "Заявок нет" })).toBeVisible();
    expect(container.querySelectorAll(".crm-shipments-table__row")).toHaveLength(0);
    expect(container.querySelectorAll(".crm-shipments-table__skeleton-row")).toHaveLength(0);
  });

  it("выбор этапа в legacy-списке отправляется на сервер как отбор", async () => {
    selectUiView("old");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { ...page(SHIPMENTS), totals: TOTALS } },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });
    await screen.findByText("ООО Ромашка", undefined, { timeout: 5000 });

    const select = screen.getByRole("combobox");
    await user.selectOptions(select, "loaded");

    await waitFor(() =>
      expect(server?.calls.some((call) => call.url.includes("status=loaded"))).toBe(true),
    );
  });

  it("новый вид хранит выбор статуса в адресе и отправляет его в API", async () => {
    selectUiView("new");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { ...page(SHIPMENTS), totals: TOTALS } },
    ]);

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route
          path="/shipments"
          element={
            <>
              <ShipmentsPage />
              <RouteSearch />
            </>
          }
        />
      </Routes>,
      { route: "/shipments" },
    );
    await screen.findByText("ООО Ромашка", undefined, { timeout: 5000 });

    const statusChip = screen.getByRole("button", { name: "Загружены" });
    expect(statusChip).toHaveAttribute("aria-pressed", "false");
    expect(statusChip).not.toHaveTextContent(/\d/);
    await user.click(statusChip);

    expect(screen.getByRole("button", { name: "Загружены" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await waitFor(() =>
      expect(screen.getByTestId("route-search")).toHaveTextContent("status=loaded"),
    );
    await waitFor(() =>
      expect(
        server?.calls.some(
          (call) =>
            new URL(call.url, "http://fake-api.local").searchParams.get("status") === "loaded",
        ),
      ).toBe(true),
    );
  });

  it("поиск уходит в запрос с задержкой (не на каждое нажатие клавиши)", async () => {
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { ...page(SHIPMENTS), totals: TOTALS } },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });
    await screen.findByText("ООО Ромашка", undefined, { timeout: 5000 });

    const before = server.calls.filter((call) => call.url.includes("/shipments")).length;
    await user.type(screen.getByPlaceholderText(/Поиск/i), "Ромашка");

    // Менеджеру подсказки о сотрудниках не показываются — отбор админский.
    expect(screen.queryByText("Сотрудники")).not.toBeInTheDocument();

    // Сразу после ввода новый запрос ещё не ушёл — это и есть дебаунс.
    expect(server.calls.filter((call) => call.url.includes("/shipments")).length).toBe(before);

    await waitFor(
      () =>
        expect(
          server?.calls.some(
            (call) => call.url.includes("/shipments") && call.url.includes("search="),
          ),
        ).toBe(true),
      { timeout: 3000 },
    );
  });

  it("загружает следующую страницу и сохраняет поиск со статусом", async () => {
    setAccessToken("токен");
    const secondShipment = { ...SHIPMENTS[0], id: 102, number: "102", lead_name: "ООО Вторая" };
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      {
        path: "/shipments",
        query: { page: "1", status: "loaded", search: "Ромашка" },
        response: { count: 2, next: 2, previous: null, results: SHIPMENTS, totals: TOTALS },
      },
      {
        path: "/shipments",
        query: { page: "2", status: "loaded", search: "Ромашка" },
        response: {
          count: 2,
          next: null,
          previous: 1,
          results: [secondShipment],
          totals: TOTALS,
        },
      },
    ]);

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route path="/shipments" element={<ShipmentsPage />} />
      </Routes>,
      { route: "/shipments?status=loaded&search=Ромашка" },
    );

    expect(await screen.findByRole("link", { name: "101" })).toBeVisible();
    const more = screen.getByRole("button", { name: "Показать ещё 1 из 2" });
    await user.click(more);

    expect(await screen.findByRole("link", { name: "102" })).toBeVisible();
    expect(
      server.calls.some((call) => {
        const url = new URL(call.url, "http://fake-api.local");
        return (
          url.searchParams.get("page") === "2" &&
          url.searchParams.get("status") === "loaded" &&
          url.searchParams.get("search") === "Ромашка"
        );
      }),
    ).toBe(true);
    expect(screen.queryByRole("button", { name: /Показать ещё/ })).not.toBeInTheDocument();
  });

  it.each(UI_VIEWS)(
    "догружает вторую страницу 81-заявочного отбора, сохраняя серверные итоги и фильтры (%s вид)",
    async (view) => {
      // Выбор варианта живёт только в тестовом контексте; роль администратора
      // не влияет на фиксированный продуктовый вид.
      selectUiView(view);
      setAccessToken("токен");

      const firstPage = Array.from({ length: 80 }, (_, index) => {
        if (index === 0) return shipmentWithAmount(1, "-0.01", "0.01");
        if (index === 1) return shipmentWithAmount(2, null, null);
        return shipmentWithAmount(index + 1, "1.00", "10.00");
      });
      const secondPageShipment = shipmentWithAmount(81, "-123.45", "0.02");
      const filteredShipment = {
        ...shipmentWithAmount(901, "12.34", "56.78"),
        status: "checked",
      };
      const firstFilterTotals = { margin: "9876.54", customer_total: "1234567.89" };
      const changedFilterTotals = { margin: "12345.67", customer_total: "76543.21" };
      const threeFilters = {
        page: "1",
        page_size: "80",
        status: "loaded",
        search: "Ромашка",
        assigned_to: "2",
      };

      server = startFakeApi([
        { path: "/auth/me", response: ADMIN },
        { path: "/admin/users", response: USERS },
        // useShipments starts while /auth/me is loading; serve that temporary
        // no-employee query as well, then assert the admin's three-filter query.
        {
          path: "/shipments",
          query: {
            page: "1",
            page_size: "80",
            status: "loaded",
            search: "Ромашка",
            assigned_to: "2",
          },
          response: {
            count: 81,
            next: 2,
            previous: null,
            results: firstPage,
            totals: firstFilterTotals,
          },
        },
        {
          path: "/shipments",
          query: {
            page: "2",
            page_size: "80",
            status: "loaded",
            search: "Ромашка",
            assigned_to: "2",
          },
          response: {
            count: 81,
            next: null,
            previous: 1,
            results: [secondPageShipment],
            totals: firstFilterTotals,
          },
        },
        {
          path: "/shipments",
          query: {
            page: "1",
            page_size: "80",
            status: "checked",
            search: "Ромашка",
            assigned_to: "2",
          },
          response: {
            count: 1,
            next: null,
            previous: null,
            results: [filteredShipment],
            totals: changedFilterTotals,
          },
        },
        {
          path: "/shipments",
          query: { page: "1", page_size: "80", status: "loaded", search: "Ромашка" },
          response: {
            count: 1,
            next: null,
            previous: null,
            results: [shipmentWithAmount(900, "0.01", "0.02")],
            totals: { margin: "0.01", customer_total: "0.02" },
          },
        },
      ]);

      const user = userEvent.setup();
      const { container } = renderWithProviders(
        <Routes>
          <Route
            path="/shipments"
            element={
              <>
                <ShipmentsPage />
                <RouteSearch />
              </>
            }
          />
        </Routes>,
        { route: "/shipments?status=loaded&search=Ромашка&employee=2" },
      );

      expect(await screen.findByRole("link", { name: "S-001" })).toBeVisible();
      expect(document.documentElement).toHaveAttribute("data-ui", view);
      expect(localStorage.getItem(`crm.ui.${ADMIN.id}.v1`)).toBeNull();
      expect(container.querySelectorAll("thead th")).toHaveLength(8);
      expect(container.querySelectorAll("tbody tr")).toHaveLength(80);
      expect(screen.getByText(/1-80 \/ 81/)).toBeVisible();

      const hasRequest = (expected: Record<string, string>) =>
        server?.calls.some((call) => {
          const url = new URL(call.url, "http://fake-api.local");
          return (
            url.pathname === "/api/v1/shipments" &&
            Object.entries(expected).every(([key, value]) => url.searchParams.get(key) === value)
          );
        }) ?? false;
      await waitFor(() => expect(hasRequest(threeFilters)).toBe(true));

      // В итоговой строке первая ячейка занимает шесть колонок (colSpan=6),
      // поэтому физические ячейки сумм — в позициях 1 и 2.
      const totalCells = () => container.querySelector("tfoot tr")?.querySelectorAll("td");
      expect(totalCells()?.[1]).toHaveTextContent(formatMoney(9876.54));
      expect(totalCells()?.[2]).toHaveTextContent(formatMoney(1234567.89));
      // Это заведомо не сумма первой страницы: в ней 77.99 маржи и 780.01 всего.
      expect(screen.queryByText(formatMoney(77.99))).not.toBeInTheDocument();
      expect(screen.queryByText(formatMoney(780.01))).not.toBeInTheDocument();

      const negativeRow = screen.getByRole("link", { name: "S-001" }).closest("tr");
      const nullRow = screen.getByRole("link", { name: "S-002" }).closest("tr");
      expect(negativeRow?.querySelectorAll("td")[6]).toHaveTextContent(formatMoney(-0.01));
      expect(negativeRow?.querySelectorAll("td")[7]).toHaveTextContent(formatMoney(0.01));
      expect(nullRow?.querySelectorAll("td")[6]).toHaveTextContent("—");
      expect(nullRow?.querySelectorAll("td")[7]).toHaveTextContent("—");

      await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 81" }));
      expect(await screen.findByRole("link", { name: "S-081" })).toBeVisible();
      await waitFor(() => expect(container.querySelectorAll("tbody tr")).toHaveLength(81));
      expect(screen.getByRole("link", { name: "S-001" })).toBeVisible();
      expect(screen.getByRole("link", { name: "S-080" })).toBeVisible();
      expect(screen.queryByRole("link", { name: "S-082" })).not.toBeInTheDocument();
      expect(screen.getByText(/1-81 \/ 81/)).toBeVisible();
      expect(
        screen.getByRole("link", { name: "S-081" }).closest("tr")?.querySelectorAll("td")[6],
      ).toHaveTextContent(formatMoney(-123.45));
      expect(
        screen.getByRole("link", { name: "S-081" }).closest("tr")?.querySelectorAll("td")[7],
      ).toHaveTextContent(formatMoney(0.02));
      expect(totalCells()?.[1]).toHaveTextContent(formatMoney(9876.54));
      expect(totalCells()?.[2]).toHaveTextContent(formatMoney(1234567.89));
      // После догрузки видимые строки суммируются в -45.46 и 780.03,
      // но «Итого» остаётся серверным итогом всего фильтра.
      expect(screen.queryByText(formatMoney(-45.46))).not.toBeInTheDocument();
      expect(screen.queryByText(formatMoney(780.03))).not.toBeInTheDocument();
      expect(
        hasRequest({
          page: "2",
          page_size: "80",
          status: "loaded",
          search: "Ромашка",
          assigned_to: "2",
        }),
      ).toBe(true);

      // Меняем статус после догрузки, сохраняя поиск и отбор сотрудника.
      // Новый результат не должен склеиться со страницами старого фильтра.
      if (view === "new") {
        await user.click(screen.getByRole("button", { name: "Проверены" }));
      } else {
        await user.selectOptions(screen.getByRole("combobox"), "checked");
      }
      expect(await screen.findByRole("link", { name: "S-901" })).toBeVisible();
      await waitFor(() => expect(container.querySelectorAll("tbody tr")).toHaveLength(1));
      expect(screen.queryByRole("link", { name: "S-001" })).not.toBeInTheDocument();
      expect(screen.queryByRole("link", { name: "S-081" })).not.toBeInTheDocument();
      expect(screen.getByTestId("route-search")).toHaveTextContent("status=checked");
      expect(screen.getByTestId("route-search")).toHaveTextContent("employee=2");
      await waitFor(() =>
        expect(
          hasRequest({
            page: "1",
            page_size: "80",
            status: "checked",
            search: "Ромашка",
            assigned_to: "2",
          }),
        ).toBe(true),
      );
      const changedTotalCells = container.querySelector("tfoot tr")?.querySelectorAll("td");
      expect(changedTotalCells?.[1]).toHaveTextContent(formatMoney(12345.67));
      expect(changedTotalCells?.[2]).toHaveTextContent(formatMoney(76543.21));
    },
  );

  it("в новом виде показывает скелетон, пока первая страница загружается", async () => {
    selectUiView("new");
    setAccessToken("токен");
    const pendingPage = deferred<unknown>();
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: () => pendingPage.promise },
    ]);

    const { container } = renderWithProviders(<ShipmentsPage />, { route: "/shipments" });

    expect(await screen.findByText("Загрузка заявок…")).toBeVisible();
    expect(container.querySelectorAll(".crm-shipments-table__skeleton-row")).toHaveLength(5);
    expect(screen.queryByRole("heading", { name: "Заявок нет" })).not.toBeInTheDocument();

    pendingPage.resolve({
      ...page([]),
      totals: { margin: "0.00", customer_total: "0.00" },
    });
    expect(await screen.findByRole("heading", { name: "Заявок нет" })).toBeVisible();
  });

  it("в новом виде показывает pending для догрузки следующей страницы", async () => {
    selectUiView("new");
    setAccessToken("токен");
    const secondPage = deferred<unknown>();
    const nextShipment = { ...SHIPMENTS[0], id: 102, number: "102", lead_name: "ООО Вторая" };
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      {
        path: "/shipments",
        query: { page: "1" },
        response: { ...page(SHIPMENTS), count: 2, next: 2, totals: TOTALS },
      },
      {
        path: "/shipments",
        query: { page: "2" },
        response: () => secondPage.promise,
      },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });
    expect(await screen.findByRole("link", { name: "101" })).toBeVisible();
    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 2" }));

    expect(await screen.findByRole("button", { name: "Загрузка…" })).toBeDisabled();
    await waitFor(() =>
      expect(
        server?.calls.some(
          (call) => new URL(call.url, "http://fake-api.local").searchParams.get("page") === "2",
        ),
      ).toBe(true),
    );
    expect(screen.getByRole("link", { name: "101" })).toBeVisible();

    secondPage.resolve({
      count: 2,
      next: null,
      previous: 1,
      results: [nextShipment],
      totals: TOTALS,
    });
    expect(await screen.findByRole("link", { name: "102" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /Показать ещё/ })).not.toBeInTheDocument();
  });

  it("отображает ошибку существующего API-хука и повторяет запрос по кнопке", async () => {
    selectUiView("new");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { detail: "upstream failed" }, status: 500 },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Не удалось загрузить заявки.");

    await user.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() =>
      expect(server?.calls.filter((call) => call.url.includes("/shipments"))).toHaveLength(2),
    );
  });

  it("оставляет исходное представление legacy-списка при ошибке API", async () => {
    selectUiView("old");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/shipments", response: { detail: "upstream failed" }, status: 500 },
    ]);

    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });

    expect(await screen.findByText("Заявок нет.")).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.queryByText("Не удалось загрузить заявки.")).not.toBeInTheDocument();
  });

  it("показывает отдельную ошибку, если хук не смог догрузить страницу", async () => {
    selectUiView("new");
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      {
        path: "/shipments",
        query: { page: "1" },
        response: { ...page(SHIPMENTS), count: 2, next: 2, totals: TOTALS },
      },
      {
        path: "/shipments",
        query: { page: "2" },
        response: { detail: "upstream failed" },
        status: 500,
      },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<ShipmentsPage />, { route: "/shipments" });
    await screen.findByRole("link", { name: "101" });
    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 2" }));

    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Не удалось загрузить следующую страницу заявок.",
    );
    const failedPageCalls = server.calls.filter(
      (call) => new URL(call.url, "http://fake-api.local").searchParams.get("page") === "2",
    ).length;
    await user.click(screen.getByRole("button", { name: "Повторить" }));
    await waitFor(() => {
      const calls = server?.calls.filter(
        (call) => new URL(call.url, "http://fake-api.local").searchParams.get("page") === "2",
      );
      expect(calls).toHaveLength(failedPageCalls + 1);
    });
  });

  it.each(UI_VIEWS)("админ находит заявки сотрудника через общий поиск (%s вид)", async (view) => {
    selectUiView(view);
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/auth/me", response: ADMIN },
      { path: "/admin/users", response: USERS },
      { path: "/shipments", response: { ...page(SHIPMENTS), totals: TOTALS } },
    ]);

    const user = userEvent.setup();
    renderWithProviders(
      <Routes>
        <Route
          path="/shipments"
          element={
            <>
              <ShipmentsPage />
              <RouteSearch />
            </>
          }
        />
      </Routes>,
      { route: "/shipments" },
    );
    await screen.findByText("ООО Ромашка", undefined, { timeout: 5000 });
    expect(document.documentElement).toHaveAttribute("data-ui", view);
    expect(localStorage.getItem(`crm.ui.${ADMIN.id}.v1`)).toBeNull();

    // Набираем фамилию — под полем поиска появляются подсказки, как на доске.
    await user.type(screen.getByPlaceholderText(/Поиск/i), "Кузнецов");
    const suggestion = await screen.findByRole("button", { name: /Кузнецов Денис/ });
    expect(suggestion).toBeVisible();

    // Клик — список перезагружается заявками сотрудника, поиск очищается.
    await user.click(suggestion);
    await waitFor(
      () => expect(server?.calls.some((call) => call.url.includes("assigned_to=2"))).toBe(true),
      { timeout: 3000 },
    );
    await waitFor(() => expect(screen.getByTestId("route-search")).toHaveTextContent("employee=2"));
    expect(await screen.findByText(/Заявки сотрудника: Кузнецов Денис/)).toBeVisible();
    expect((screen.getByPlaceholderText(/Поиск/i) as HTMLInputElement).value).toBe("");

    // «Показать все» снимает отбор сотрудника.
    await user.click(screen.getByRole("button", { name: /показать все/ }));
    await waitFor(() => {
      const calls = server?.calls.filter((call) => call.url.includes("/shipments")) ?? [];
      const last = calls[calls.length - 1];
      expect(last && !last.url.includes("assigned_to=")).toBe(true);
    });
    expect(screen.queryByText(/Заявки сотрудника/)).not.toBeInTheDocument();
    expect(screen.getByTestId("route-search")).not.toHaveTextContent("employee=");
  });
});
