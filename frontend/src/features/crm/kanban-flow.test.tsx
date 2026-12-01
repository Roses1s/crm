/**
 * Сценарий «менеджер работает с доской лидов».
 *
 * Подменяется только сеть: страница тянет этапы и лиды настоящими запросами,
 * раскладывает карточки по колонкам и переносит лид на другой этап через
 * меню карточки (клавиатурный путь — то же самое делает перетаскивание мышью).
 */

import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it } from "vitest";

import { KanbanPage } from "@/features/crm/KanbanPage";
import { setAccessToken, clearTokens } from "@/shared/api/auth";
import { page, startFakeApi, type FakeServer } from "@/test/fake-api";
import { renderWithProviders, setTestUiView } from "@/test/utils";

const STAGES = [
  { id: 1, name: "Новый", sequence: 1, color: "" },
  { id: 2, name: "В работе", sequence: 2, color: "" },
];

const LEADS = [
  {
    id: 10,
    name: "ООО Ромашка",
    inn: "7701234567",
    logist_contact: "Иван",
    logist_phone: "+7 900 000-00-00",
    logist_email: null,
    accountant_name: null,
    priority: 0,
    is_archived: false,
    loss_reason_id: null,
    loss_reason_name: null,
    stage_id: 1,
    stage_name: "Новый",
    assigned_to_id: 1,
    assigned_to_email: "manager@crmdetroid.ru",
    assigned_to_name: "Мария Петрова",
    tags: [],
    created_at: "2026-10-01T10:00:00+03:00",
    updated_at: "2026-10-01T10:00:00+03:00",
  },
  {
    id: 11,
    name: "АО Вектор",
    inn: "7707654321",
    logist_contact: "Пётр",
    logist_phone: "+7 900 111-11-11",
    logist_email: null,
    accountant_name: null,
    priority: 0,
    is_archived: false,
    loss_reason_id: null,
    loss_reason_name: null,
    stage_id: 2,
    stage_name: "В работе",
    assigned_to_id: 1,
    assigned_to_email: "manager@crmdetroid.ru",
    assigned_to_name: "Мария Петрова",
    tags: [],
    created_at: "2026-10-01T10:00:00+03:00",
    updated_at: "2026-10-01T10:00:00+03:00",
  },
];

type TestLead = (typeof LEADS)[number];

function makeLeads(count: number, startId: number, startNumber = 1): TestLead[] {
  return Array.from({ length: count }, (_, index) => {
    const id = startId + index;
    return {
      ...LEADS[0]!,
      id,
      name: `Клиент ${startNumber + index}`,
      inn: String(id).padStart(10, "0"),
    };
  });
}

const ME = {
  id: 1,
  email: "manager@crmdetroid.ru",
  first_name: "Мария",
  last_name: "Петрова",
  role: "manager" as const,
  is_active: true,
};

function startBoard(): FakeServer {
  return startFakeApi([
    { path: "/auth/me", response: ME },
    { path: "/admin/users", response: [] },
    { path: "/crm/stages", response: STAGES },
    { path: "/crm/tags", response: [] },
    { path: "/crm/leads", query: { stage: "1" }, response: page([LEADS[0]]) },
    { path: "/crm/leads", query: { stage: "2" }, response: page([LEADS[1]]) },
  ]);
}

let server: FakeServer | undefined;

afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.clear();
});

describe("Сценарий: доска лидов", () => {
  it("загружает этапы и раскладывает карточки по колонкам", async () => {
    setAccessToken("токен");
    server = startBoard();

    renderWithProviders(<KanbanPage />, { route: "/crm/leads" });

    // Карточки обоих лидов пришли с сервера и отрисованы.
    expect(
      (await screen.findAllByText(/ООО Ромашка/, undefined, { timeout: 5000 })).length,
    ).toBeGreaterThan(0);
    expect(
      (await screen.findAllByText(/АО Вектор/, undefined, { timeout: 5000 })).length,
    ).toBeGreaterThan(0);

    // Названия этапов — заголовки колонок (слово «Новый» есть ещё на кнопке
    // создания, поэтому проверяем, что оно встречается больше одного раза).
    expect(screen.getAllByText("Новый").length).toBeGreaterThan(1);
    expect(screen.getByText("В работе")).toBeInTheDocument();

    expect(server.called("GET", "/crm/stages")).toBe(true);
    expect(server.called("GET", "/crm/leads")).toBe(true);
  });

  it("новая доска использует живые лиды, скрывает ИНН и меню, сохраняя переход", async () => {
    setTestUiView("new");
    setAccessToken("токен");
    server = startBoard();

    const { container } = renderWithProviders(<KanbanPage />, { route: "/crm" });

    await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
    const cardLink = await screen.findByRole("link", { name: /ООО Ромашка/ });
    expect(cardLink).toHaveAttribute("href", "/crm/leads/10");
    expect(container.querySelector(".crm-kanban-column--new")).toBeInTheDocument();
    expect(container.querySelector(".crm-lead-card--new")).toBeInTheDocument();
    expect(screen.queryByText(/7701234567/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Меню карточки" })).not.toBeInTheDocument();
    expect(screen.getAllByRole("button", { name: "Приоритет 1" })).toHaveLength(2);
    expect(screen.getAllByText("Карточек")).toHaveLength(2);
  });

  it("legacy-разметка догружает 21-ю карточку порцией по 20 и показывает серверный итог", async () => {
    setTestUiView("old");
    setAccessToken("токен");
    const firstPage = makeLeads(20, 100);
    const twentyFirst = makeLeads(1, 120, 21);
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/admin/users", response: [] },
      { path: "/crm/stages", response: STAGES },
      { path: "/crm/tags", response: [] },
      {
        path: "/crm/leads",
        query: { stage: "1", page: "2", page_size: "20", is_archived: "false" },
        response: { results: twentyFirst, count: 21, next: null, previous: 1 },
      },
      {
        path: "/crm/leads",
        query: { stage: "1", page_size: "20", is_archived: "false" },
        response: { results: firstPage, count: 21, next: 2, previous: null },
      },
      {
        path: "/crm/leads",
        query: { stage: "2", page_size: "20", is_archived: "false" },
        response: page([]),
      },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<KanbanPage />, { route: "/crm" });

    expect(await screen.findByRole("button", { name: "Показать ещё 1 из 21" })).toBeVisible();
    expect(screen.getByLabelText("Лидов в этапе: 21")).toHaveTextContent("21");
    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 21" }));

    expect(await screen.findByRole("heading", { name: /Клиент 21/ })).toBeVisible();
    expect(
      server.calls.some(
        (call) =>
          call.url.includes("stage=1") &&
          call.url.includes("page=2") &&
          call.url.includes("page_size=20"),
      ),
    ).toBe(true);
  });

  it("новый вид догружает 81-й лид порцией по 80 без потери группировки", async () => {
    setTestUiView("new");
    setAccessToken("токен");
    const firstPage = makeLeads(80, 200);
    const eightyFirst = makeLeads(1, 280, 81);
    server = startFakeApi([
      { path: "/auth/me", response: ME },
      { path: "/admin/users", response: [] },
      { path: "/crm/stages", response: STAGES },
      {
        path: "/crm/leads",
        query: { page: "2", page_size: "80", is_archived: "false" },
        response: { results: eightyFirst, count: 81, next: null, previous: 1 },
      },
      {
        path: "/crm/leads",
        query: { page_size: "80", is_archived: "false" },
        response: { results: firstPage, count: 81, next: 2, previous: null },
      },
    ]);

    const user = userEvent.setup();
    renderWithProviders(<KanbanPage />, { route: "/crm?view=list" });

    expect(await screen.findByText("Клиент 1")).toBeVisible();
    expect(screen.getByRole("button", { name: "Показать ещё 1 из 81" })).toBeVisible();
    expect(document.documentElement).toHaveAttribute("data-ui", "new");
    await user.click(screen.getByRole("button", { name: "Показать ещё 1 из 81" }));

    expect(await screen.findByText("Клиент 81")).toBeVisible();
    expect(screen.queryByRole("button", { name: "Показать ещё 1 из 81" })).not.toBeInTheDocument();
    expect(
      server.calls.some((call) => call.url.includes("page=2") && call.url.includes("page_size=80")),
    ).toBe(true);
  });

  it("поиск в шапке уходит в запрос списка", async () => {
    setAccessToken("токен");
    server = startBoard();

    const user = userEvent.setup();
    renderWithProviders(<KanbanPage />, { route: "/crm/leads" });
    await screen.findAllByText(/ООО Ромашка/, undefined, { timeout: 5000 });

    await user.type(screen.getByPlaceholderText(/Поиск/i), "Ромашка");

    // Строка поиска уходит на сервер (с задержкой — ждём появления запроса).
    await waitFor(
      () =>
        expect(
          server?.calls.some((call) => call.url.includes("leads") && call.url.includes("search=")),
        ).toBe(true),
      { timeout: 3000 },
    );
  });

  it("карточку можно открыть из меню — ссылка ведёт на её адрес", async () => {
    setTestUiView("old");
    setAccessToken("токен");
    server = startBoard();

    const user = userEvent.setup();
    renderWithProviders(<KanbanPage />, { route: "/crm/leads" });
    await screen.findAllByText(/ООО Ромашка/, undefined, { timeout: 5000 });

    // У каждой карточки своя кнопка меню; берём первую (лид 10).
    await user.click(screen.getAllByRole("button", { name: "Меню карточки" })[0]);

    expect(screen.getByRole("menu")).toBeInTheDocument();
    const open = await screen.findByRole("menuitem", { name: "Открыть" });
    expect(open).toHaveAttribute("href", "/crm/leads/10");
  });

  it("карточка доступна с клавиатуры: есть подпись для скринридера", async () => {
    setAccessToken("токен");
    server = startBoard();

    renderWithProviders(<KanbanPage />, { route: "/crm/leads" });
    await screen.findAllByText(/ООО Ромашка/, undefined, { timeout: 5000 });

    // Это то, что озвучивает скринридер при наведении фокуса на карточку.
    expect(screen.getByLabelText("Переместить ООО Ромашка")).toBeInTheDocument();
  });
});
