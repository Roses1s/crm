/**
 * Форма заявки на уровне страницы: дата создания (заявку часто заводят
 * в CRM позже, чем она реально возникла, и нужно уметь исправить её задним
 * числом), маржа по серверной ставке, защита несохранённых правок
 * и проводка полей блоков «Информация о грузе», «Информация о выгрузке»,
 * «Информация о погрузке», «Сведения о перевозчике» и шапки «Заявка»
 * до сохранения. Шапка проверяется «сквозным» путём: выбор лида, поиск лида
 * и подстановка лида по ссылке `?lead=` — с настоящими запросами и проверкой,
 * что лишнего на сервер не уходит.
 */
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { afterEach, expect, it } from "vitest";

import { ShipmentFormPage } from "./ShipmentFormPage";
import { clearTokens, setAccessToken } from "@/shared/api/auth";
import { page, startFakeApi, type FakeServer } from "@/test/fake-api";
import { ToastProvider } from "@/shared/ui/toast";
import { renderWithDataRouter } from "@/test/utils";

const ME = {
  id: 1,
  email: "manager@crmdetroid.ru",
  first_name: "Мария",
  last_name: "Петрова",
  role: "manager" as const,
  is_active: true,
};

const ADMIN = { ...ME, email: "admin@crmdetroid.ru", role: "admin" as const };

const SHIPMENT = {
  id: 101,
  number: "101",
  lead_id: 10,
  lead_name: "ООО «Ромашка»",
  seller_name: "Мария Петрова",
  status: "new",
  transport_type: "tent",
  route: "Москва — Казань",
  address_loading: "",
  address_unloading: "",
  contact_loading_name: "",
  contact_loading_phone: "",
  contact_unloading_name: "",
  contact_unloading_phone: "",
  cargo_weight: null,
  cargo_volume: null,
  comment: "",
  customer_price: null,
  customer_tax: "vat_22",
  carrier_price: null,
  carrier_tax: "vat_22",
  customer_address: "",
  customer_contact: "",
  customer_signer: "",
  loading_cities: [],
  loading_date_from: null,
  loading_date_to: null,
  loading_time_from: "",
  loading_time_to: "",
  unloading_cities: [],
  unloading_date_from: null,
  unloading_date_to: null,
  unloading_time_from: "",
  unloading_time_to: "",
  carrier_name: "",
  carrier_inn: "",
  carrier_contact: "",
  vehicle: "",
  vehicle_number: "",
  has_trailer: false,
  trailer_number: "",
  driver_name: "",
  driver_phone: "",
  driver_passport: "",
  carrier_signer: "",
  cargo_type: "",
  cargo_packaging: "",
  capacity: null,
  body_type: [],
  loading_method: [],
  tags: [],
  created_at: "2026-01-15T09:30:00+00:00",
};

let server: FakeServer | undefined;
afterEach(() => {
  server?.restore();
  server = undefined;
  clearTokens();
  localStorage.removeItem("crm.ui.1.v1");
  document.documentElement.removeAttribute("data-ui");
});

const VIEW_VARIANTS = [
  { name: "legacy", storageValue: "old", expectedUi: "old" },
  { name: "new", storageValue: "new", expectedUi: "new" },
] as const;

type ViewVariant = (typeof VIEW_VARIANTS)[number];
const LEGACY_VIEW = VIEW_VARIANTS[0];
const NEW_VIEW = VIEW_VARIANTS[1];

function commonRoutes(shipment: unknown = SHIPMENT, currentUser: unknown = ME) {
  return [
    { path: "/auth/me", response: currentUser },
    { path: "/meta", response: { margin_deduction_rate: "0.25" } },
    { path: "/shipments/101/attachments", response: [] },
    { path: "/shipments/101/timeline", response: [] },
    { path: "/shipments/101", response: shipment },
    { path: "/crm/leads", response: page([]) },
    { path: "/crm/tags", response: [] },
  ];
}

async function renderShipment(view: ViewVariant, route = "/shipments/101") {
  // Реальный пользователь в этих тестах — ME с id=1; у каждого вида
  // явно устанавливаем его личную настройку до первого запроса /auth/me.
  localStorage.setItem("crm.ui.1.v1", view.storageValue);
  const rendered = renderWithDataRouter(
    <ToastProvider>
      <Routes>
        <Route path="/shipments/:id" element={<ShipmentFormPage />} />
        <Route path="/shipments" element={<p>Список заявок</p>} />
      </Routes>
    </ToastProvider>,
    { route },
  );
  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi));
  return rendered;
}

function shipmentsLink(view: ViewVariant) {
  return view.expectedUi === "new"
    ? within(screen.getByRole("navigation", { name: "Основные разделы" })).getByRole("link", {
        name: "Заявки",
      })
    : screen.getByRole("link", { name: "Заявки" });
}

it.each(VIEW_VARIANTS)("$name: дата создания заполняется из карточки заявки", async (view) => {
  setAccessToken("токен");
  server = startFakeApi(commonRoutes());

  await renderShipment(view);

  const input = (await screen.findByLabelText("Дата создания")) as HTMLInputElement;
  // В часовом поясе теста (UTC) совпадает буквально; важно само наличие
  // значения — поле не должно оставаться пустым у уже сохранённой заявки.
  await waitFor(() => expect(input.value).toBe("2026-01-15T09:30"));
});

it.each(VIEW_VARIANTS)(
  "$name: изменённая дата создания уходит на сервер при сохранении",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => {
          const updates = body as { created_at?: string };
          return {
            ...SHIPMENT,
            ...updates,
            created_at: updates.created_at
              ? new Date(updates.created_at).toISOString()
              : SHIPMENT.created_at,
          };
        },
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    const input = (await screen.findByLabelText("Дата создания")) as HTMLInputElement;
    await waitFor(() => expect(input.value).toBe("2026-01-15T09:30"));

    await user.clear(input);
    await user.type(input, "2025-12-01T00:00");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
    const patch = server.calls.find(
      (c) => c.method === "PATCH" && c.url.includes("/shipments/101"),
    );
    expect((patch?.body as { created_at?: string })?.created_at).toBe(
      new Date("2025-12-01T00:00").toISOString(),
    );
  },
);

it.each(VIEW_VARIANTS)(
  "$name: маржа на вкладке «Позиции заказа» считается по ставке с сервера (Т-08)",
  async (view) => {
    setAccessToken("токен");
    // Ставку вычета форма знает только из ответа /meta — локальной копии нет.
    server = startFakeApi(commonRoutes());

    const user = userEvent.setup();
    await renderShipment(view);

    await user.click(await screen.findByRole("button", { name: "Позиции заказа" }));
    await user.type(await screen.findByLabelText("Цена для заказчика"), "122000");
    // У перевозчика НДС нет: «Без НДС» выбираем во втором налоговом списке
    // (первый — у заказчика; на странице есть и другие выпадающие списки).
    const noVatOptions = screen.getAllByRole("option", { name: "Без НДС" });
    const carrierTaxSelect = noVatOptions[1].closest("select");
    expect(carrierTaxSelect).not.toBeNull();
    await user.selectOptions(carrierTaxSelect!, "no_vat");
    await user.type(await screen.findByLabelText("Цена для перевозчика"), "80000");

    // 122 000 с НДС 22% — это 100 000 без НДС; (100 000 − 80 000) × 0,75 = 15 000.
    // ru-RU группирует разряды неразрывным пробелом (U+00A0) — сравниваем сами.
    await screen.findByText(
      (_content, element) =>
        element?.tagName === "SPAN" && element.textContent?.replace(/\u00A0/g, " ") === "15 000,00",
    );
  },
);

it.each(VIEW_VARIANTS)(
  "$name: сохраняет изменённую заявку перед переходом по внутренней ссылке",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    const createdAt = (await screen.findByLabelText("Дата создания")) as HTMLInputElement;
    await waitFor(() => expect(createdAt.value).toBe("2026-01-15T09:30"));
    expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi);
    await user.clear(createdAt);
    await user.type(createdAt, "2025-12-01T00:00");
    await user.click(shipmentsLink(view));

    expect(await screen.findByRole("dialog", { name: "Несохранённые изменения" })).toBeVisible();
    expect(screen.queryByText("Список заявок")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Сохранить и перейти" }));

    expect(await screen.findByText("Список заявок")).toBeVisible();
    expect(server.called("PATCH", "/shipments/101")).toBe(true);
  },
);

it("оформляет общий диалог заявки CRM-вариантом в новом виде", async () => {
  setAccessToken("токен");
  server = startFakeApi([
    ...commonRoutes(),
    {
      method: "PATCH",
      path: "/shipments/101",
      response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
    },
  ]);

  const user = userEvent.setup();
  await renderShipment(NEW_VIEW);

  const createdAt = (await screen.findByLabelText("Дата создания")) as HTMLInputElement;
  await waitFor(() => expect(createdAt.value).toBe("2026-01-15T09:30"));
  await user.clear(createdAt);
  await user.type(createdAt, "2025-12-01T00:00");
  await user.click(
    within(screen.getByRole("navigation", { name: "Основные разделы" })).getByRole("link", {
      name: "Заявки",
    }),
  );

  const dialog = await screen.findByRole("dialog", { name: "Несохранённые изменения" });
  expect(document.documentElement).toHaveAttribute("data-ui", "new");
  expect(dialog).toHaveClass("nv-modal-panel--crm-new");
  expect(dialog.parentElement).toHaveClass("nv-modal-backdrop--crm-new");
});

it("переключает только оформление, сохраняя черновик, скрытые теги и нетронутые поля", async () => {
  setAccessToken("токен");
  const shipmentWithHiddenTag = {
    ...SHIPMENT,
    address_unloading: "Склад на улице Ленина",
    tags: [{ id: 17, name: "Важный тег", color: "purple" }],
  };
  server = startFakeApi([
    ...commonRoutes(shipmentWithHiddenTag),
    {
      method: "PATCH",
      path: "/shipments/101",
      response: (body: unknown) => ({ ...shipmentWithHiddenTag, ...(body as object) }),
    },
  ]);

  const user = userEvent.setup();
  await renderShipment(LEGACY_VIEW);

  const addressLoading = await screen.findByLabelText("Адрес погрузки");
  await user.type(addressLoading, "Пункт на улице Мира");
  await user.click(screen.getByRole("button", { name: "Меню профиля" }));
  await user.click(screen.getByRole("switch", { name: "Новый вид" }));

  await waitFor(() => expect(document.documentElement).toHaveAttribute("data-ui", "new"));
  expect(addressLoading).toHaveValue("Пункт на улице Мира");
  expect(document.querySelector(".crm-shipment-record-header--new")).toBeInTheDocument();
  expect(document.querySelectorAll(".crm-shipment-group")).toHaveLength(5);
  expect(document.querySelectorAll(".crm-shipment-form-group--new")).toHaveLength(3);
  expect(document.querySelectorAll(".crm-token-field--new")).toHaveLength(4);
  expect(document.querySelector(".crm-lead-chatter--new")).toBeInTheDocument();
  expect(document.querySelector(".crm-lead-notebook--new")).toBeInTheDocument();

  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));

  const patch = server.calls.find(
    (call) => call.method === "PATCH" && call.url.includes("/shipments/101"),
  );
  expect(patch?.body).toMatchObject({
    address_loading: "Пункт на улице Мира",
    address_unloading: "Склад на улице Ленина",
    tag_ids: [17],
  });
  expect(
    server.calls.some((call) => call.method === "POST" && call.url.includes("/shipments")),
  ).toBe(false);
});

it.each(VIEW_VARIANTS)("$name: защищает даже новую заявку без выбранного лида", async (view) => {
  setAccessToken("токен");
  server = startFakeApi(commonRoutes());

  const user = userEvent.setup();
  await renderShipment(view, "/shipments/new");

  await user.type(await screen.findByLabelText("Адрес погрузки"), "Склад на Севере");
  await user.click(shipmentsLink(view));

  expect(await screen.findByRole("dialog", { name: "Несохранённые изменения" })).toBeVisible();
  expect(screen.getByRole("button", { name: "Сохранить и перейти" })).toBeDisabled();
});

it.each(VIEW_VARIANTS)(
  "$name: правки блока «Информация о грузе» уходят на сервер теми же полями",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    // Заполняем все восемь полей блока — значения нарочно разные, чтобы
    // перепутанные местами обработчики было видно сразу.
    await user.type(await screen.findByLabelText("Тип груза"), "Химгрузы");
    await user.type(screen.getByLabelText("Упаковка"), "Биг-бэги");
    await user.type(screen.getByLabelText("Объём кузова, м³"), "92,5");
    await user.type(screen.getByLabelText("Вес груза, т"), "21");
    await user.type(screen.getByLabelText("Грузоподъёмность, т"), "22");
    await user.type(screen.getByLabelText("Тип кузова"), "изотерм{Enter}");
    await user.type(screen.getByLabelText("Способ погрузки"), "боковая{Enter}");
    await user.selectOptions(screen.getByLabelText("Тип транспорта"), "ref");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
    const patch = server.calls.find(
      (c) => c.method === "PATCH" && c.url.includes("/shipments/101"),
    );
    expect(patch?.body).toMatchObject({
      cargo_type: "Химгрузы",
      cargo_packaging: "Биг-бэги",
      cargo_volume: "92,5",
      cargo_weight: "21",
      capacity: "22",
      body_type: ["изотерм"],
      loading_method: ["боковая"],
      transport_type: "ref",
    });
  },
);

it.each(VIEW_VARIANTS)(
  "$name: правки блока «Информация о выгрузке» уходят на сервер теми же полями",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    // Шесть полей блока: значения нарочно разные, чтобы перепутанные местами
    // обработчики было видно сразу.
    await user.type(await screen.findByLabelText("Города выгрузки"), "Казань{Enter}");
    await user.type(screen.getByLabelText("Адрес выгрузки"), "Склад №2");
    await user.type(
      screen.getByLabelText("Контактное лицо на выгрузке и телефон"),
      "Петров Пётр, +7 900 111-22-33",
    );
    // Даты и время берём по id: подпись «Время» есть и у погрузки, и у выгрузки.
    fireEvent.change(document.getElementById("ship-unload-date-from")!, {
      target: { value: "2026-02-10" },
    });
    fireEvent.change(document.getElementById("ship-unload-date-to")!, {
      target: { value: "2026-02-11" },
    });
    await user.type(document.getElementById("ship-unload-time-from")!, "14:00");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
    const patch = server.calls.find(
      (c) => c.method === "PATCH" && c.url.includes("/shipments/101"),
    );
    expect(patch?.body).toMatchObject({
      unloading_cities: ["Казань"],
      address_unloading: "Склад №2",
      contact_unloading_name: "Петров Пётр, +7 900 111-22-33",
      unloading_date_from: "2026-02-10",
      unloading_date_to: "2026-02-11",
      unloading_time_from: "14:00",
    });
  },
);

it.each(VIEW_VARIANTS)(
  "$name: правки блока «Информация о погрузке» уходят на сервер теми же полями",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    // Шесть полей блока: значения нарочно разные, чтобы перепутанные местами
    // обработчики было видно сразу.
    await user.type(await screen.findByLabelText("Города погрузки"), "Тверь{Enter}");
    await user.type(screen.getByLabelText("Адрес погрузки"), "Склад №7");
    await user.type(
      screen.getByLabelText("Контактное лицо на погрузке и телефон"),
      "Сидоров Сидор, +7 900 222-33-44",
    );
    // Даты и время берём по id: подпись «Время» есть и у погрузки, и у выгрузки.
    fireEvent.change(document.getElementById("ship-load-date-from")!, {
      target: { value: "2026-03-01" },
    });
    fireEvent.change(document.getElementById("ship-load-date-to")!, {
      target: { value: "2026-03-02" },
    });
    await user.type(document.getElementById("ship-load-time-from")!, "07:45");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
    const patch = server.calls.find(
      (c) => c.method === "PATCH" && c.url.includes("/shipments/101"),
    );
    expect(patch?.body).toMatchObject({
      loading_cities: ["Тверь"],
      address_loading: "Склад №7",
      contact_loading_name: "Сидоров Сидор, +7 900 222-33-44",
      loading_date_from: "2026-03-01",
      loading_date_to: "2026-03-02",
      loading_time_from: "07:45",
    });
  },
);

it.each(VIEW_VARIANTS)(
  "$name: правки блока «Сведения о перевозчике» уходят на сервер теми же полями",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(),
      {
        method: "PATCH",
        path: "/shipments/101",
        response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
      },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    // Значения вписываем целиком (клик и вставка): по буквам контролируемое поле
    // зовёт обработчик на каждый символ, а нам важны итоговые поля запроса.
    const fill = async (label: string, value: string) => {
      const input = screen.getByLabelText(label);
      await user.click(input);
      await user.paste(value);
    };

    // «Номер прицепа» — единственное условное поле блока: без галочки его нет.
    // Сначала дожидаемся самой формы (иначе проверка на отсутствие поля была бы
    // пустой: пока данные грузятся, на экране ничего нет).
    const trailerCheckbox = await screen.findByRole("checkbox", { name: "Есть прицеп" });
    expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi);
    expect(screen.queryByLabelText("Номер прицепа")).toBeNull();
    await user.click(trailerCheckbox);
    expect(screen.getByLabelText("Номер прицепа")).toBeVisible();

    const detailsToggle =
      view.name === "new" ? screen.getByRole("button", { name: "Водитель и подписант" }) : null;
    if (detailsToggle) {
      expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
      await user.click(detailsToggle);
      expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
    }

    await fill("Перевозчик", "ООО Транс");
    await fill("ИНН перевозчика", "7701234567");
    await fill("Контакт перевозчика", "Иванов, +7 900 000-00-00");
    await fill("ТС (марка)", "Volvo FH");
    await fill("Номер ТС", "А123ВС77");
    await fill("Номер прицепа", "ЕК4567");
    await fill("ФИО водителя", "Сидоров Сидор");
    await fill("Телефон водителя", "+7 900 111-22-33");
    await fill("Паспорт водителя", "4509 123456");
    await fill("Кто подписывает", "Директор Петров");

    if (detailsToggle) {
      await user.click(detailsToggle);
      expect(detailsToggle).toHaveAttribute("aria-expanded", "false");
      const hiddenDriverName = screen.getByLabelText("ФИО водителя");
      expect(hiddenDriverName).not.toBeVisible();
      expect(hiddenDriverName).toHaveValue("Сидоров Сидор");
      await user.click(detailsToggle);
      expect(detailsToggle).toHaveAttribute("aria-expanded", "true");
      expect(hiddenDriverName).toBeVisible();
      expect(hiddenDriverName).toHaveValue("Сидоров Сидор");
      await user.click(detailsToggle);
    }

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
    // Берём последний запрос: до нажатия «Сохранить» могло сработать
    // автосохранение с частью полей.
    const patches = server.calls.filter(
      (c) => c.method === "PATCH" && c.url.includes("/shipments/101"),
    );
    expect(patches[patches.length - 1]?.body).toMatchObject({
      carrier_name: "ООО Транс",
      carrier_inn: "7701234567",
      carrier_contact: "Иванов, +7 900 000-00-00",
      vehicle: "Volvo FH",
      vehicle_number: "А123ВС77",
      has_trailer: true,
      trailer_number: "ЕК4567",
      driver_name: "Сидоров Сидор",
      driver_phone: "+7 900 111-22-33",
      driver_passport: "4509 123456",
      carrier_signer: "Директор Петров",
    });
  },
);

const LEAD_LUTIK = {
  id: 42,
  name: "ООО «Лютик»",
  inn: "7712345678",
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
  assigned_to_id: null,
  assigned_to_email: null,
  assigned_to_name: null,
  tags: [],
  created_at: "2026-01-01T00:00:00+00:00",
  updated_at: "2026-01-01T00:00:00+00:00",
};

const LEAD_PETROV = { ...LEAD_LUTIK, id: 43, name: "ИП Петров", inn: "500100732259" };

/** Запросы не-GET: сохранение, смена этапа и прочие изменения. */
function writeCalls() {
  return server?.calls.filter((call) => call.method !== "GET") ?? [];
}

it.each(VIEW_VARIANTS)("$name: выбор лида уходит в новую заявку тем же полем", async (view) => {
  setAccessToken("токен");
  // Адреса для конкретных лидов — раньше общего списка: поддельный сервер
  // подбирает маршрут по началу адреса.
  server = startFakeApi([
    { path: "/crm/leads/43", response: LEAD_PETROV },
    { path: "/crm/leads/42", response: LEAD_LUTIK },
    { path: "/crm/leads", response: page([LEAD_LUTIK, LEAD_PETROV]) },
    {
      method: "POST",
      path: "/shipments",
      response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
    },
    ...commonRoutes(),
  ]);

  const user = userEvent.setup();
  await renderShipment(view, "/shipments/new");

  const select = (await screen.findByLabelText("Лид")) as HTMLSelectElement;
  // Список лидов приходит запросом: ждём, пока в списке появятся оба.
  await waitFor(() => expect(select.options.length).toBe(3));
  await user.selectOptions(select, "42");
  expect(select.value).toBe("42");

  // Новую заявку создаёт человек: до нажатия «Сохранить» ничего не уходит.
  expect(writeCalls()).toEqual([]);

  await user.click(screen.getByRole("button", { name: "Сохранить" }));

  await waitFor(() => expect(server?.called("POST", "/shipments")).toBe(true));
  const post = writeCalls()[0];
  expect(post?.body).toMatchObject({ lead_id: 42 });
});

it.each(VIEW_VARIANTS)(
  "$name: поиск лида идёт на сервер и не делает новую заявку несохранённой",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      { path: "/crm/leads", query: { search: "лютик" }, response: page([LEAD_LUTIK]) },
      { path: "/crm/leads", response: page([LEAD_LUTIK, LEAD_PETROV]) },
      ...commonRoutes(),
    ]);

    const user = userEvent.setup();
    await renderShipment(view, "/shipments/new");

    const search = await screen.findByLabelText("Поиск лида");
    await user.click(search);
    await user.paste("лютик");

    // Список запрашивается заново с текстом поиска, и на экране остаётся один лид.
    await waitFor(() =>
      expect(
        server?.calls.some((call) => decodeURIComponent(call.url).includes("search=лютик")),
      ).toBe(true),
    );
    const select = (await screen.findByLabelText("Лид")) as HTMLSelectElement;
    await waitFor(() =>
      expect([...select.options].map((option) => option.textContent)).toEqual([
        "Выберите лид",
        "ООО «Лютик» · 7712345678",
      ]),
    );

    // Заявку поиск не меняет: ни запросов на сохранение, ни «несохранённых правок».
    expect(writeCalls()).toEqual([]);
    expect(screen.queryByLabelText("Несохранённые изменения")).toBeNull();
    expect(screen.queryByRole("button", { name: "Сохранить" })).toBeNull();

    // И уход со страницы не спрашивает про несохранённые изменения.
    await user.click(shipmentsLink(view));
    expect(await screen.findByText("Список заявок")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Несохранённые изменения" })).toBeNull();
  },
);

it.each(VIEW_VARIANTS)(
  "$name: ссылка ?lead=42 подставляет лида и не делает форму несохранённой",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([{ path: "/crm/leads/42", response: LEAD_LUTIK }, ...commonRoutes()]);

    const user = userEvent.setup();
    await renderShipment(view, "/shipments/new?lead=42");

    // Лид подставлен выбранным — отдельным пунктом, потому что в списке его нет.
    const select = (await screen.findByLabelText("Лид")) as HTMLSelectElement;
    await waitFor(() => expect(select.value).toBe("42"));
    await waitFor(() =>
      expect([...select.options].map((option) => option.textContent)).toEqual([
        "Выберите лид",
        "ООО «Лютик» · 7712345678",
      ]),
    );

    // Форма не «грязная»: уход без вопросов и без запросов сохранения.
    await user.click(shipmentsLink(view));
    expect(await screen.findByText("Список заявок")).toBeVisible();
    expect(screen.queryByRole("dialog", { name: "Несохранённые изменения" })).toBeNull();
    expect(writeCalls()).toEqual([]);
  },
);

it.each(VIEW_VARIANTS)(
  "$name: новая заявка без лида не уходит на сервер и объясняет, чего не хватает",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi(commonRoutes());

    const user = userEvent.setup();
    await renderShipment(view, "/shipments/new");

    // Правка поля шапки делает форму несохранённой — в хедере появляется «Сохранить».
    const contact = await screen.findByLabelText("Контакт заказчика");
    await user.click(contact);
    await user.paste("Мария");

    await user.click(screen.getByRole("button", { name: "Сохранить" }));

    expect(await screen.findByText("Выберите лид, по которому создаётся заявка")).toBeVisible();
    expect(writeCalls()).toEqual([]);
  },
);

it("номер заявки уходит на сервер без лишних пробелов", async () => {
  setAccessToken("токен");
  server = startFakeApi([
    ...commonRoutes(),
    {
      method: "PATCH",
      path: "/shipments/101",
      response: (body: unknown) => ({ ...SHIPMENT, ...(body as object) }),
    },
  ]);

  const user = userEvent.setup();
  await renderShipment(LEGACY_VIEW);

  const number = (await screen.findByLabelText("Номер заявки")) as HTMLInputElement;
  await waitFor(() => expect(number.value).toBe("101"));

  await user.clear(number);
  await user.click(number);
  await user.paste("  777  ");
  await user.click(screen.getByRole("button", { name: "Сохранить" }));

  await waitFor(() => expect(server?.called("PATCH", "/shipments/101")).toBe(true));
  // Берём последний запрос: до кнопки могло успеть сработать автосохранение.
  const patches = server.calls.filter((call) => call.method === "PATCH");
  expect((patches[patches.length - 1]?.body as { number?: string })?.number).toBe("777");
});

it("пустой номер у существующей заявки не уходит на сервер", async () => {
  setAccessToken("токен");
  // Маршрута сохранения нет вовсе: любой ушедший запрос сразу виден в журнале.
  server = startFakeApi(commonRoutes());

  const user = userEvent.setup();
  await renderShipment(LEGACY_VIEW);

  const number = (await screen.findByLabelText("Номер заявки")) as HTMLInputElement;
  await waitFor(() => expect(number.value).toBe("101"));

  await user.clear(number);
  await user.click(screen.getByRole("button", { name: "Сохранить" }));

  expect(await screen.findByText("Номер заявки не может быть пустым")).toBeVisible();
  expect(writeCalls()).toEqual([]);
});

it("копирует заявку в новый черновик без номера, статуса и старой даты", async () => {
  setAccessToken("токен");
  const copySource = {
    ...SHIPMENT,
    comment: "Комментарий исходной заявки",
    carrier_name: "ООО Перевозчик",
    loading_cities: ["Москва"] as string[],
  };
  server = startFakeApi([
    ...commonRoutes(copySource),
    {
      method: "POST",
      path: "/shipments",
      status: 201,
      response: (body: unknown) => ({ ...SHIPMENT, id: 102, number: "102", ...(body as object) }),
    },
    { path: "/shipments/102/attachments", response: [] },
    { path: "/shipments/102/timeline", response: [] },
    { path: "/shipments/102", response: { ...SHIPMENT, id: 102, number: "102" } },
  ]);

  const user = userEvent.setup();
  await renderShipment(LEGACY_VIEW);

  await screen.findByLabelText("Номер заявки");
  await user.click(screen.getByRole("button", { name: "Копировать заявку" }));

  expect(await screen.findByText("Копия заявки")).toBeVisible();
  const number = (await screen.findByLabelText("Номер заявки")) as HTMLInputElement;
  const createdAt = (await screen.findByLabelText("Дата создания")) as HTMLInputElement;
  await waitFor(() => expect(number.value).toBe(""));
  expect(createdAt.value).not.toBe("2026-01-15T09:30");

  await user.click(screen.getByRole("button", { name: "Сохранить" }));
  await waitFor(() => expect(server?.called("POST", "/shipments")).toBe(true));

  const post = server.calls.find(
    (call) => call.method === "POST" && call.url.startsWith("/api/v1/shipments"),
  );
  const body = post?.body as Record<string, unknown>;
  expect(body).toMatchObject({
    number: "",
    lead_id: 10,
    comment: copySource.comment,
    carrier_name: copySource.carrier_name,
    loading_cities: copySource.loading_cities,
  });
  expect(body.created_at).not.toBe(SHIPMENT.created_at);
  expect(body).not.toHaveProperty("status");
  expect(body).not.toHaveProperty("attachments");
});

it("в новом виде копия остаётся черновиком с пустым номером до явного сохранения", async () => {
  setAccessToken("токен");
  server = startFakeApi(commonRoutes());

  const user = userEvent.setup();
  const { router } = await renderShipment(NEW_VIEW);

  await screen.findByLabelText("Номер заявки");
  await user.click(await screen.findByRole("button", { name: "Копировать заявку" }));

  await waitFor(() => {
    expect(router.state.location.pathname).toBe("/shipments/new");
    expect(router.state.location.search).toBe("?copy=101");
  });
  expect(await screen.findByText("Копия заявки")).toBeVisible();
  const number = (await screen.findByLabelText("Номер заявки")) as HTMLInputElement;
  await waitFor(() => expect(number.value).toBe(""));
  expect(screen.getByRole("button", { name: "Сохранить" })).toBeVisible();
  expect(document.documentElement).toHaveAttribute("data-ui", "new");
  expect(
    server.calls.some((call) => call.method === "POST" && call.url.includes("/shipments")),
  ).toBe(false);
});

it.each(VIEW_VARIANTS)(
  "$name: смена статуса отправляет только настоящий запрос изменения этапа",
  async (view) => {
    setAccessToken("токен");
    let currentShipment = SHIPMENT;
    const routes = commonRoutes().filter((route) => route.path !== "/shipments/101");
    server = startFakeApi([
      {
        method: "PATCH",
        path: "/shipments/101/status",
        response: (body: unknown) => {
          currentShipment = { ...SHIPMENT, status: (body as { status: string }).status };
          return currentShipment;
        },
      },
      { path: "/shipments/101", response: () => currentShipment },
      ...routes,
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    const newStage = await screen.findByRole("button", { name: "Машина загрузилась" });
    await waitFor(() =>
      expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi),
    );
    await user.click(newStage);

    await waitFor(() => expect(server?.called("PATCH", "/shipments/101/status")).toBe(true));
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Машина загрузилась" })).toHaveAttribute(
        "aria-current",
        "step",
      ),
    );
    const patches = server.calls.filter((call) => call.method === "PATCH");
    expect(patches).toHaveLength(1);
    expect(patches[0]?.url).toContain("/shipments/101/status");
    expect(patches[0]?.body).toEqual({ status: "loaded" });
  },
);

it.each(VIEW_VARIANTS)(
  "$name: неудачная загрузка исходной заявки оставляет копию безопасным черновиком",
  async (view) => {
    setAccessToken("токен");
    const routes = commonRoutes().filter((route) => route.path !== "/shipments/101");
    server = startFakeApi([
      {
        path: "/shipments/101",
        status: 503,
        response: { detail: "Источник копии временно недоступен" },
      },
      ...routes,
    ]);

    await renderShipment(view, "/shipments/new?copy=101");

    expect(
      await screen.findByText("Не удалось загрузить исходную заявку для копирования."),
    ).toBeVisible();
    expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi);
    expect(server?.called("GET", "/shipments/101")).toBe(true);
    expect(writeCalls()).toEqual([]);
  },
);

it.each(VIEW_VARIANTS)("$name: уход без сохранения не отправляет правки", async (view) => {
  setAccessToken("токен");
  server = startFakeApi(commonRoutes());

  const user = userEvent.setup();
  await renderShipment(view);
  const address = await screen.findByLabelText("Адрес погрузки");
  expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi);
  await user.type(address, "Черновой склад");
  await user.click(shipmentsLink(view));

  expect(await screen.findByRole("dialog", { name: "Несохранённые изменения" })).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Уйти без сохранения" }));

  expect(await screen.findByText("Список заявок")).toBeVisible();
  expect(writeCalls()).toEqual([]);
});

it.each(VIEW_VARIANTS)(
  "$name: остаться в диалоге сохраняет черновик на странице без запроса",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi(commonRoutes());

    const user = userEvent.setup();
    const { router } = await renderShipment(view);
    const address = await screen.findByLabelText("Адрес погрузки");
    expect(document.documentElement).toHaveAttribute("data-ui", view.expectedUi);
    await user.type(address, "Черновой склад");
    await user.click(shipmentsLink(view));

    const dialog = await screen.findByRole("dialog", { name: "Несохранённые изменения" });
    await user.click(within(dialog).getByRole("button", { name: "Остаться" }));

    expect(screen.queryByRole("dialog", { name: "Несохранённые изменения" })).toBeNull();
    expect(router.state.location.pathname).toBe("/shipments/101");
    expect(address).toHaveValue("Черновой склад");
    expect(writeCalls()).toEqual([]);
  },
);

it.each(VIEW_VARIANTS)(
  "$name: менеджер не видит действие безвозвратного удаления заявки",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi(commonRoutes());

    await renderShipment(view);

    await screen.findByLabelText("Номер заявки");
    expect(screen.queryByRole("button", { name: "Удалить заявку" })).not.toBeInTheDocument();
  },
);

it("в новом виде диалог удаления получает явный CRM-вариант", async () => {
  setAccessToken("токен");
  server = startFakeApi(commonRoutes(SHIPMENT, ADMIN));

  const user = userEvent.setup();
  await renderShipment(NEW_VIEW);
  await user.click(await screen.findByRole("button", { name: "Удалить заявку" }));

  const dialog = await screen.findByRole("dialog", { name: "Удаление заявки" });
  expect(dialog).toHaveClass("nv-modal-panel--crm-new");
  expect(dialog.parentElement).toHaveClass("nv-modal-backdrop--crm-new");
});

it.each(VIEW_VARIANTS)(
  "$name: администратор удаляет заявку только после подтверждения и возвращается к списку",
  async (view) => {
    setAccessToken("токен");
    server = startFakeApi([
      ...commonRoutes(SHIPMENT, ADMIN),
      { method: "DELETE", path: "/shipments/101", response: null },
    ]);

    const user = userEvent.setup();
    await renderShipment(view);

    await user.click(await screen.findByRole("button", { name: "Удалить заявку" }));
    const dialog = await screen.findByRole("dialog", { name: "Удаление заявки" });
    expect(dialog).toHaveTextContent("Заявка №101");
    expect(dialog).toHaveTextContent("Связанный лид и остальные его заявки останутся.");

    await user.click(screen.getByRole("button", { name: "Отмена" }));
    expect(server.called("DELETE", "/shipments/101")).toBe(false);
    expect(screen.queryByRole("dialog", { name: "Удаление заявки" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Удалить заявку" }));
    await user.click(screen.getByRole("button", { name: "Удалить навсегда" }));

    await waitFor(() => expect(server?.called("DELETE", "/shipments/101")).toBe(true));
    expect(await screen.findByText("Список заявок")).toBeVisible();
  },
);
