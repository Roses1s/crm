import { writeFile } from "node:fs/promises";

import { expect, test, type Page, type Request, type TestInfo } from "@playwright/test";

// Эта длинная visual-matrix спецификация должна сообщать исходный результат,
// а не скрывать воспроизводимое расхождение автоматическим retry из CI.
test.describe.configure({ retries: 0 });

const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const DESIGN_REFERENCE_URL = process.env.DESIGN_REFERENCE_URL;
const VIEWPORTS = [
  { width: 1568, height: 720 },
  { width: 1568, height: 680 },
  { width: 1280, height: 720 },
  { width: 1280, height: 680 },
  { width: 1240, height: 720 },
  { width: 1240, height: 680 },
  { width: 900, height: 720 },
  { width: 900, height: 680 },
  { width: 680, height: 720 },
  { width: 680, height: 680 },
  { width: 390, height: 720 },
  { width: 390, height: 680 },
] as const;

type UiView = "old" | "new";
type Theme = "light" | "dark";
type VisualBox = {
  width: number;
  height: number;
  background: string;
  gap: string;
  display: string;
  flexDirection: string;
};
type VisualMetrics = {
  viewport: { width: number; height: number };
  documentWidth: number;
  bodyWidth: number;
  shell: VisualBox | null;
  sidebar: VisualBox | null;
  topbar: VisualBox | null;
  board: VisualBox | null;
  column: VisualBox | null;
  card: VisualBox | null;
  heading: string;
  firstStage: string;
  theme: string;
};
type SurfaceBox = VisualBox & {
  x: number;
  y: number;
  scrollWidth: number;
  clientWidth: number;
};
type SurfaceMetrics = {
  viewport: { width: number; height: number };
  documentWidth: number;
  bodyWidth: number;
  rootFontSize: string;
  shell: SurfaceBox | null;
  sidebar: SurfaceBox | null;
  topbar: SurfaceBox | null;
  region: SurfaceBox | null;
  rowCount: number;
  itemCount: number;
  title: string;
  theme: string;
};
type SurfaceSetup = "none" | "lead-list" | "customers-tiles" | "customers-table";
type SurfaceId =
  | "lead-list"
  | "lead-record"
  | "customers-tiles"
  | "customers-table"
  | "shipments-list"
  | "shipment-record"
  | "accounting"
  | "admin-users"
  | "admin-accountants"
  | "admin-security";
type TextClipping = {
  tag: string;
  className: string;
  text: string;
  client: [number, number];
  scroll: [number, number];
  overflow: [string, string];
};
type SurfaceSpec = {
  id: SurfaceId;
  crmPath: string;
  referencePath: string;
  crmReady: string;
  referenceReady: string;
  crmRegion: string;
  referenceRegion: string;
  setup: SurfaceSetup;
  card: boolean;
  crmTextSelectors: string[];
  referenceTextSelectors: string[];
  dataNote: string;
};
type TextScaleResult = {
  scale: number;
  rootFontSizeBefore: string;
  rootFontSizeAfter: string;
  scaledElementCount: number;
  samples: { selector: string; before: string; after: string }[];
};
type PairedSurfaceCase = {
  surface: SurfaceId;
  theme: Theme;
  viewport: { width: number; height: number };
  textScale: 1 | 1.25;
  metrics: { crm: SurfaceMetrics; reference: SurfaceMetrics };
  geometryDelta: ReturnType<typeof geometryDelta>;
  textScaleMetrics?: { crm: TextScaleResult; reference: TextScaleResult };
  clippedText?: { crm: TextClipping[]; reference: TextClipping[] };
  dataNote: string;
};
type KanbanCardContent = {
  title: string;
  contact: string;
  linkAccessibleSnapshot: string;
  contactExposedToAccessibilityTree: boolean;
};
type KanbanTextStressCase = {
  theme: Theme;
  viewport: { width: number; height: number };
  textScaleMetrics: { crm: TextScaleResult; reference: TextScaleResult };
  metrics: { crm: VisualMetrics; reference: VisualMetrics };
  clippedText: { crm: TextClipping[]; reference: TextClipping[] };
  cardContent: { crm: KanbanCardContent; reference: KanbanCardContent };
};

const SCREEN_VIEWPORTS = [
  { width: 1568, height: 720 },
  { width: 1280, height: 720 },
  { width: 1240, height: 720 },
  { width: 900, height: 720 },
  { width: 680, height: 720 },
  { width: 390, height: 720 },
] as const;
const TEXT_STRESS_VIEWPORTS = [
  { width: 1280, height: 680 },
  { width: 390, height: 680 },
] as const;
const PAIRED_THEMES = ["light", "dark"] as const satisfies readonly Theme[];
const KANBAN_TEXT_SELECTORS = [".crm-lead-card__title", ".crm-lead-card__contact"] as const;
const REFERENCE_KANBAN_TEXT_SELECTORS = [".lead-card__link", ".lead-card__sub"] as const;
const TEXT_CLIP_CHECK_SELECTORS = [
  "button",
  "a",
  "label",
  "h1",
  "h2",
  "h3",
  "p",
  "[role='button']",
  "[role='tab']",
  "[role='status']",
  "[role='alert']",
] as const;

const PAIRED_SURFACES: readonly SurfaceSpec[] = [
  {
    id: "lead-list",
    crmPath: "/crm?view=list",
    referencePath: "/crm",
    crmReady: ".crm-lead-list__table",
    referenceReady: ".leads-table",
    crmRegion: ".crm-lead-list",
    referenceRegion: ".table-wrap",
    setup: "lead-list",
    card: false,
    crmTextSelectors: [
      ".nv-control-panel__title",
      ".crm-lead-list__group-name",
      ".crm-lead-list__more",
    ],
    referenceTextSelectors: [".topbar__title", ".list-group__name", ".leads-table th"],
    dataNote:
      "CRM использует изолированный E2E-набор из 161 лида и принятую таблицу из восьми столбцов; в закреплённом макете — статические демонстрационные записи и дополнительные поля. Значения и число строк различаются по данным и не являются целью попиксельного совпадения.",
  },
  {
    id: "lead-record",
    crmPath: "/crm/leads/161",
    referencePath: "/crm/leads/1",
    crmReady: ".crm-lead-workspace--new",
    referenceReady: ".lead-layout",
    crmRegion: ".crm-lead-workspace--new",
    referenceRegion: ".lead-layout",
    setup: "none",
    card: true,
    crmTextSelectors: [
      ".crm-lead-record-header__title",
      ".crm-lead-record-header__meta",
      ".crm-lead-record-header__button",
      ".crm-lead-stagebar button",
      ".crm-lead-form-group--new label",
    ],
    referenceTextSelectors: [
      ".lead-head__title",
      ".lead-head__meta",
      ".lead-stagebar button",
      ".lead-form label",
    ],
    dataNote:
      "Обе страницы открывают карточку лида, но тестовый набор CRM и статический макет содержат разные значения, историю и вложения. Сверяется раскладка формы и ленты, а не пиксели записей.",
  },
  {
    id: "customers-tiles",
    crmPath: "/customers",
    referencePath: "/customers",
    crmReady: ".crm-customer-tile--new",
    referenceReady: ".client-tile",
    crmRegion: ".crm-customers-page--new",
    referenceRegion: ".client-tiles-wrap",
    setup: "customers-tiles",
    card: false,
    crmTextSelectors: [
      ".nv-control-panel__title",
      ".crm-customers-filter button",
      ".crm-customer-tile__name--new",
      ".crm-customer-tile__inn--new",
      ".crm-customer-tile__seller-name--new",
    ],
    referenceTextSelectors: [
      ".topbar__title",
      ".client-tile__name",
      ".client-tile__inn",
      ".client-tile__owner",
    ],
    dataNote:
      "CRM использует реальные записи тестовой базы и серверное поле can_open; в макете другие примеры. Фильтры CRM: «Все / Активные / Проигранные», макета: «Все / Мои / Проигранные». Фильтр «Мои» не подменяет серверный фильтр активных клиентов.",
  },
  {
    id: "customers-table",
    crmPath: "/customers",
    referencePath: "/customers",
    crmReady: ".crm-customers-table",
    referenceReady: ".table-wrap table",
    crmRegion: ".crm-customers-table-wrap",
    referenceRegion: ".table-wrap",
    setup: "customers-table",
    card: false,
    crmTextSelectors: [
      ".nv-control-panel__title",
      ".crm-customers-filter button",
      ".crm-customers-table thead th",
      ".crm-customers-table__company-link",
    ],
    referenceTextSelectors: [".topbar__title", ".table-wrap th", ".cell-company__name"],
    dataNote:
      "CRM использует реальные записи тестовой базы и серверное поле can_open; в макете другие примеры. Фильтры CRM: «Все / Активные / Проигранные», макета: «Все / Мои / Проигранные». Фильтр «Мои» не подменяет серверный фильтр активных клиентов.",
  },
  {
    id: "shipments-list",
    crmPath: "/shipments",
    referencePath: "/shipments",
    crmReady: ".crm-shipments-table--new",
    referenceReady: ".shipments-table",
    crmRegion: ".crm-shipments-table-wrap",
    referenceRegion: ".table-wrap",
    setup: "none",
    card: false,
    crmTextSelectors: [
      ".nv-control-panel__title",
      ".crm-shipments-status-filter__chip",
      ".crm-shipments-table thead th",
      ".crm-shipments-table__status",
    ],
    referenceTextSelectors: [".topbar__title", ".shipments-table th", ".shipments-table .status"],
    dataNote:
      "CRM показывает заявки из тестовой PostgreSQL-базы и серверные итоги; в закреплённом макете — демонстрационные заявки и локальные итоги. Количество, даты, номера и суммы закономерно различаются.",
  },
  {
    id: "shipment-record",
    crmPath: "/shipments/161",
    referencePath: "/shipments/148",
    crmReady: ".crm-shipment-record-header--new",
    referenceReady: ".ship-grid",
    crmRegion: ".crm-lead-workspace--new",
    referenceRegion: ".ship-grid",
    setup: "none",
    card: true,
    crmTextSelectors: [
      ".crm-shipment-record-header__status",
      ".crm-lead-record-header__button",
      ".crm-lead-stagebar button",
      ".crm-shipment-form-group--new",
      ".crm-shipment-order-lines__total-label--new",
    ],
    referenceTextSelectors: [
      ".lead-head__title",
      ".lead-head__meta",
      ".ship-group .card__title",
      ".lead-field__label",
    ],
    dataNote:
      "Тестовая заявка CRM PW-161 и заявка 148 в макете заполнены по-разному. Парные скриншоты сверяют те же области формы; значения, статусы, суммы и события ленты не должны совпадать.",
  },
  {
    id: "accounting",
    crmPath: "/accounting",
    referencePath: "/accounting",
    crmReady: "[data-accounting-page] .accounting-new-view__grid",
    referenceReady: ".kpi-grid",
    crmRegion: ".accounting-new-view__card",
    referenceRegion: ".card",
    setup: "none",
    card: false,
    crmTextSelectors: [
      ".accounting-new-view__notice-title",
      ".accounting-new-view__notice-description",
      ".accounting-new-view__preview-title",
      ".accounting-new-view__preview-caption",
    ],
    referenceTextSelectors: [
      ".topbar__title",
      ".card__title",
      ".card__sub",
      ".kpi__label",
      ".kpi__foot",
    ],
    dataNote:
      "В обеих версиях бухгалтерские операции не подключены. CRM показывает только пять согласованных статичных блоков; подписи и иллюстрации макета могут отличаться, API и бухгалтерских данных нет.",
  },
  {
    id: "admin-users",
    crmPath: "/admin/users",
    referencePath: "/admin",
    crmReady: ".nv-admin-table--users",
    referenceReady: ".admin-content table",
    crmRegion: ".nv-admin-page__layout",
    referenceRegion: ".admin-layout",
    setup: "none",
    card: false,
    crmTextSelectors: [
      ".nv-admin-panel__heading h2",
      ".nv-admin-panel__subtitle",
      ".nv-admin-action",
    ],
    referenceTextSelectors: [
      ".topbar__title",
      ".admin-nav__item",
      ".admin-content th",
      ".admin-content td",
    ],
    dataNote:
      "CRM загружает трёх пользователей тестовой базы, макет показывает статические примеры. Сводка KPI, имеющаяся только в макете, исключена по принятому решению J11.",
  },
  {
    id: "admin-accountants",
    crmPath: "/admin/accountants",
    referencePath: "/admin?section=accountants",
    crmReady: ".nv-admin-table--accountants",
    referenceReady: ".admin-content table",
    crmRegion: ".nv-admin-page__layout",
    referenceRegion: ".admin-layout",
    setup: "none",
    card: false,
    crmTextSelectors: [
      ".nv-admin-panel__heading h2",
      ".nv-admin-panel__subtitle",
      ".nv-admin-action",
    ],
    referenceTextSelectors: [
      ".topbar__title",
      ".admin-nav__item",
      ".admin-content th",
      ".admin-content td",
    ],
    dataNote:
      "В изолированной базе CRM нет бухгалтеров, в макете есть статические примеры. Переключатели счетов и банка, имеющиеся только в макете, исключены по принятому решению J12.",
  },
  {
    id: "admin-security",
    crmPath: "/admin/security",
    referencePath: "/admin?section=security",
    crmReady: ".nv-admin-security",
    referenceReady: ".admin-content",
    crmRegion: ".nv-admin-page__layout",
    referenceRegion: ".admin-layout",
    setup: "none",
    card: false,
    crmTextSelectors: [
      ".nv-admin-security__title",
      ".nv-admin-security__note",
      ".nv-admin-security__heading h2",
      ".nv-admin-backup-item__name",
    ],
    referenceTextSelectors: [
      ".topbar__title",
      ".admin-nav__item",
      ".admin-content h2",
      ".admin-content th",
    ],
    dataNote:
      "CRM загружает данные из изолированного тестового backend, макет — статические примеры. Двухфакторный вход и управление сессиями, имеющиеся только в макете, исключены по решению J13; значения бэкапов и попыток входа не сравниваются попиксельно.",
  },
];

async function ensureProfileMenu(page: Page, open: boolean) {
  const button = page.getByRole("button", { name: "Меню профиля" });
  await expect(button).toBeVisible();
  const expanded = (await button.getAttribute("aria-expanded")) === "true";
  if (expanded !== open) await button.click();
}

async function setProfileSwitch(page: Page, name: string, enabled: boolean) {
  await ensureProfileMenu(page, true);
  const control = page.getByRole("switch", { name });
  await expect(control).toBeVisible();
  if ((await control.getAttribute("aria-checked")) !== String(enabled)) await control.click();
  await expect(control).toHaveAttribute("aria-checked", String(enabled));
}

async function setReferenceTheme(page: Page, theme: Theme) {
  const root = page.locator("html");
  const current = await root.getAttribute("data-theme");
  if (current !== theme) {
    await page
      .getByRole("button", { name: current === "dark" ? "Светлая тема" : "Тёмная тема" })
      .click();
  }
  await expect(root).toHaveAttribute("data-theme", theme);
}

type RequestDiagnosticState = {
  pending: Map<Request, string>;
  failed: string[];
};

const requestDiagnosticStates = new WeakMap<Page, RequestDiagnosticState>();

function trackPageRequests(page: Page) {
  const state: RequestDiagnosticState = { pending: new Map(), failed: [] };
  requestDiagnosticStates.set(page, state);
  page.on("request", (request) => {
    const url = new URL(request.url());
    state.pending.set(request, `${request.method()} ${url.pathname}${url.search}`);
  });
  page.on("requestfinished", (request) => state.pending.delete(request));
  page.on("requestfailed", (request) => {
    state.pending.delete(request);
    const url = new URL(request.url());
    state.failed.push(
      `${request.method()} ${url.pathname}${url.search}: ${request.failure()?.errorText ?? "failed"}`,
    );
    if (state.failed.length > 12) state.failed.shift();
  });
}

async function readOverflowDiagnosticSample(page: Page, phase: string) {
  const dom = await page.evaluate((samplePhase) => {
    const viewport = { width: window.innerWidth, height: window.innerHeight };
    const describe = (element: HTMLElement) => {
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      const text = element.innerText?.replace(/\\s+/g, " ").trim() ?? "";
      return {
        element: `${element.tagName.toLowerCase()}${element.id ? `#${element.id}` : ""}${[
          ...element.classList,
        ]
          .slice(0, 5)
          .map((name) => `.${name}`)
          .join("")}`,
        text: text.slice(0, 100),
        rect: [rect.left, rect.top, rect.right, rect.bottom].map(
          (value) => Math.round(value * 100) / 100,
        ),
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        overflowX: style.overflowX,
        display: style.display,
        visibility: style.visibility,
        position: style.position,
        transform: style.transform,
        fontFamily: style.fontFamily,
        fontSize: style.fontSize,
        lineHeight: style.lineHeight,
        whiteSpace: style.whiteSpace,
        minWidth: style.minWidth,
        flexShrink: style.flexShrink,
        gridTemplateColumns: style.gridTemplateColumns,
      };
    };
    const elements = [...document.body.querySelectorAll<HTMLElement>("*")];
    const documentWidth = document.documentElement.scrollWidth;
    const outsideRight = elements
      .map((element, index) => ({ element, index, rect: element.getBoundingClientRect() }))
      .filter(
        ({ rect }) =>
          rect.width > 0 && rect.right > viewport.width + 1 && rect.right <= documentWidth + 1,
      )
      .sort((left, right) => right.rect.right - left.rect.right || right.index - left.index)
      .slice(0, 12)
      .map(({ element }) => describe(element));
    const shell = document.querySelector<HTMLElement>(".crm-app-shell");
    const shellStyle = shell ? getComputedStyle(shell) : null;
    const shellAnimations = shell
      ? document
          .getAnimations()
          .filter((animation) => (animation.effect as KeyframeEffect | null)?.target === shell)
          .map((animation) => ({
            property:
              (animation as Animation & { transitionProperty?: string }).transitionProperty ?? null,
            playState: animation.playState,
            currentTime: Math.round(Number(animation.currentTime ?? 0)),
          }))
      : [];
    const visibleIndicators = [
      ...document.querySelectorAll<HTMLElement>(
        '[aria-busy="true"], [role="progressbar"], [data-loading="true"], .nv-skeleton, .crm-customers-loading, .crm-shipments-loading, .crm-lead-list__skeleton',
      ),
    ]
      .filter((element) => {
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return rect.width > 0 && rect.height > 0 && style.display !== "none";
      })
      .slice(0, 12)
      .map((element) => ({
        ...describe(element),
        ariaBusy: element.getAttribute("aria-busy"),
        role: element.getAttribute("role"),
      }));
    const fontFaces = [...document.fonts].map((face) => ({
      family: face.family,
      status: face.status,
      weight: face.weight,
      style: face.style,
    }));

    return {
      phase: samplePhase,
      capturedAt: Math.round(performance.now() * 100) / 100,
      url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
      title: document.title,
      readyState: document.readyState,
      viewport,
      document: {
        clientWidth: document.documentElement.clientWidth,
        scrollWidth: document.documentElement.scrollWidth,
        bodyClientWidth: document.body.clientWidth,
        bodyScrollWidth: document.body.scrollWidth,
      },
      shell:
        shell && shellStyle
          ? {
              rect: [
                shell.getBoundingClientRect().left,
                shell.getBoundingClientRect().right,
                shell.getBoundingClientRect().width,
              ].map((value) => Math.round(value * 100) / 100),
              clientWidth: shell.clientWidth,
              scrollWidth: shell.scrollWidth,
              paddingLeft: shellStyle.paddingLeft,
              transitionProperty: shellStyle.transitionProperty,
              transitionDuration: shellStyle.transitionDuration,
              animations: shellAnimations,
            }
          : null,
      app: {
        uiView: document.documentElement.getAttribute("data-ui"),
        shellMode:
          document.querySelector(".crm-app-shell")?.getAttribute("data-shell-mode") ?? null,
        theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
        busyCount: document.querySelectorAll('[aria-busy="true"]').length,
        loadingIndicatorCount: document.querySelectorAll(
          '[role="progressbar"], [data-loading="true"], .nv-skeleton, .crm-customers-loading, .crm-shipments-loading, .crm-lead-list__skeleton',
        ).length,
      },
      fonts: {
        status: document.fonts.status,
        count: fontFaces.length,
        faces: fontFaces.slice(0, 20),
        interVariableAvailable: document.fonts.check('400 16px "Inter Variable"'),
        jetBrainsMonoAvailable: document.fonts.check('400 16px "JetBrains Mono Variable"'),
        bodyFamily: getComputedStyle(document.body).fontFamily,
      },
      visibleIndicators,
      outsideRight,
    };
  }, phase);
  const requestState = requestDiagnosticStates.get(page);
  return {
    ...dom,
    requests: {
      pending: [...(requestState?.pending.values() ?? [])].slice(-12),
      recentFailures: requestState?.failed.slice(-8) ?? [],
    },
  };
}

async function settleShellPaddingTransition(page: Page) {
  return page.evaluate(async () => {
    const shell = document.querySelector<HTMLElement>(".crm-app-shell");
    if (!shell) return null;

    const sample = () => {
      const style = getComputedStyle(shell);
      const rect = shell.getBoundingClientRect();
      return {
        at: Math.round(performance.now() * 100) / 100,
        viewportWidth: window.innerWidth,
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        shell: {
          rect: [rect.left, rect.right, rect.width].map((value) => Math.round(value * 100) / 100),
          clientWidth: shell.clientWidth,
          scrollWidth: shell.scrollWidth,
          paddingLeft: style.paddingLeft,
          transitionProperty: style.transitionProperty,
          transitionDuration: style.transitionDuration,
          animations: shell.getAnimations().map((animation) => ({
            property:
              (animation as Animation & { transitionProperty?: string }).transitionProperty ?? null,
            playState: animation.playState,
            currentTime: Math.round(Number(animation.currentTime ?? 0)),
          })),
        },
      };
    };
    const paddingTransitions = () =>
      shell
        .getAnimations()
        .filter(
          (animation) =>
            (animation as Animation & { transitionProperty?: string }).transitionProperty ===
            "padding-left",
        );

    const before = sample();
    const pending = paddingTransitions();
    if (pending.length > 0) {
      await Promise.all(pending.map((animation) => animation.finished.catch(() => undefined)));
    }
    await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
    const after = sample();

    return { waitedForPaddingTransition: pending.length > 0, before, after };
  });
}

async function capture(
  page: Page,
  testInfo: TestInfo,
  name: string,
  assertNoOverflow = true,
  boardSelector?: string,
) {
  const layoutTransition = await settleShellPaddingTransition(page);
  const fontReadiness = await page.evaluate(async (selector) => {
    const before = {
      status: document.fonts.status,
      faces: [...document.fonts].map((face) => ({ family: face.family, status: face.status })),
    };
    await document.fonts.ready;
    const after = {
      status: document.fonts.status,
      faces: [...document.fonts].map((face) => ({ family: face.family, status: face.status })),
    };
    window.scrollTo(0, 0);
    if (selector) {
      const board = document.querySelector<HTMLElement>(selector);
      const topbar = document.querySelector<HTMLElement>(".topbar");
      if (board) {
        const topbarHeight = topbar?.getBoundingClientRect().height ?? 0;
        window.scrollTo(0, Math.max(0, board.getBoundingClientRect().top - topbarHeight));
      }
    }
    return { before, after };
  }, boardSelector);
  const dimensions = await page.evaluate(() => ({
    at: Math.round(performance.now() * 100) / 100,
    url: `${window.location.pathname}${window.location.search}${window.location.hash}`,
    readyState: document.readyState,
    theme: document.documentElement.classList.contains("dark") ? "dark" : "light",
    viewport: window.innerWidth,
    body: document.body.scrollWidth,
    document: document.documentElement.scrollWidth,
    fonts: document.fonts.status,
  }));
  if (assertNoOverflow) {
    const limit = dimensions.viewport + 1;
    if (dimensions.document > limit || dimensions.body > limit) {
      const diagnostic = {
        case: name,
        layoutTransition,
        firstMeasurement: dimensions,
        fontReadiness,
        samples: [await readOverflowDiagnosticSample(page, "immediate")],
      };
      const screenshotPath = testInfo.outputPath(`${name}-overflow.png`);
      await page.screenshot({
        path: screenshotPath,
        fullPage: false,
        animations: "disabled",
        caret: "hide",
      });
      await testInfo.attach(`${name}-overflow.png`, {
        path: screenshotPath,
        contentType: "image/png",
      });
      await page.evaluate(
        () =>
          new Promise<void>((resolve) =>
            requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
          ),
      );
      diagnostic.samples.push(
        await readOverflowDiagnosticSample(page, "after-two-animation-frames"),
      );
      await page.waitForTimeout(250);
      diagnostic.samples.push(await readOverflowDiagnosticSample(page, "after-250ms"));
      const diagnosticJson = JSON.stringify(diagnostic, null, 2);
      await testInfo.attach(`${name}-overflow.json`, {
        body: Buffer.from(diagnosticJson),
        contentType: "application/json",
      });
      const failureSummary = {
        case: name,
        layoutTransition,
        firstMeasurement: dimensions,
        fontReadiness: {
          before: fontReadiness.before.status,
          loadingBefore: fontReadiness.before.faces.filter((face) => face.status === "loading"),
          after: fontReadiness.after.status,
          loadingAfter: fontReadiness.after.faces.filter((face) => face.status === "loading"),
        },
        samples: diagnostic.samples.map((sample, index) => ({
          phase: sample.phase,
          capturedAt: sample.capturedAt,
          url: sample.url,
          readyState: sample.readyState,
          viewport: sample.viewport,
          document: sample.document,
          shell: sample.shell,
          app: sample.app,
          fonts: {
            status: sample.fonts.status,
            interAvailable: sample.fonts.interVariableAvailable,
            monoAvailable: sample.fonts.jetBrainsMonoAvailable,
            bodyFamily: sample.fonts.bodyFamily,
            loadedFaces: sample.fonts.faces.filter((face) => face.status === "loaded").length,
            loadingFaces: sample.fonts.faces.filter((face) => face.status === "loading"),
          },
          visibleIndicators: sample.visibleIndicators.slice(0, 4).map((indicator) => ({
            element: indicator.element,
            text: indicator.text,
            ariaBusy: indicator.ariaBusy,
            role: indicator.role,
          })),
          pendingRequests: sample.requests.pending.slice(-4),
          recentFailures: sample.requests.recentFailures.slice(-4),
          ...(index === 0
            ? {
                outsideRight: sample.outsideRight.slice(0, 4).map((element) => ({
                  element: element.element,
                  rect: element.rect,
                  box: [element.scrollWidth, element.clientWidth],
                  overflowX: element.overflowX,
                  position: element.position,
                  fontSize: element.fontSize,
                  text: element.text.slice(0, 60),
                })),
              }
            : {}),
        })),
      };
      const failureContext = `${name}; diagnosed overflow: ${JSON.stringify(failureSummary)}`;
      expect(
        dimensions.document,
        `Горизонтальный overflow документа: ${failureContext}`,
      ).toBeLessThanOrEqual(limit);
      expect(
        dimensions.body,
        `Горизонтальный overflow body: ${failureContext}`,
      ).toBeLessThanOrEqual(limit);
    }
  }
  await page.screenshot({
    path: testInfo.outputPath(`${name}.png`),
    fullPage: false,
    animations: "disabled",
    caret: "hide",
  });
  return layoutTransition;
}

async function readVisualMetrics(page: Page, reference: boolean): Promise<VisualMetrics> {
  return page.evaluate((isReference) => {
    const selectors = isReference
      ? {
          shell: ".app",
          sidebar: ".sidebar",
          topbar: ".topbar",
          board: ".board",
          column: ".col",
          card: ".lead-card",
          heading: ".topbar__title",
          stage: ".col__name",
        }
      : {
          shell: ".crm-app-shell",
          sidebar: ".nv-shell-sidebar",
          topbar: ".nv-control-panel__row",
          board: ".crm-kanban-renderer",
          column: ".crm-kanban-column",
          card: ".crm-lead-card",
          heading: ".nv-control-panel__title",
          stage: ".crm-kanban-stage-title__text",
        };
    const bounds = (selector: string) => {
      const element = document.querySelector<HTMLElement>(selector);
      if (!element) return null;
      const rect = element.getBoundingClientRect();
      const style = getComputedStyle(element);
      return {
        width: Math.round(rect.width * 100) / 100,
        height: Math.round(rect.height * 100) / 100,
        background: style.backgroundColor,
        gap: style.columnGap,
        display: style.display,
        flexDirection: style.flexDirection,
      };
    };
    return {
      viewport: { width: window.innerWidth, height: window.innerHeight },
      documentWidth: document.documentElement.scrollWidth,
      bodyWidth: document.body.scrollWidth,
      shell: bounds(selectors.shell),
      sidebar: bounds(selectors.sidebar),
      topbar: bounds(selectors.topbar),
      board: bounds(selectors.board),
      column: bounds(selectors.column),
      card: bounds(selectors.card),
      heading: document.querySelector(selectors.heading)?.textContent?.trim() ?? "",
      firstStage: document.querySelector(selectors.stage)?.textContent?.trim() ?? "",
      theme: isReference
        ? (document.documentElement.dataset.theme ?? "light")
        : document.documentElement.classList.contains("dark")
          ? "dark"
          : "light",
    };
  }, reference);
}

async function setPressed(locator: ReturnType<Page["locator"]>, enabled: boolean) {
  const expected = String(enabled);
  if ((await locator.getAttribute("aria-pressed")) !== expected) await locator.click();
  await expect(locator).toHaveAttribute("aria-pressed", expected);
}

async function preparePairedSurface(
  page: Page,
  referencePage: Page,
  surface: SurfaceSpec,
  theme: Theme,
) {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(surface.crmPath);
  await expect(page.locator(".crm-app-shell")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await setProfileSwitch(page, "Тёмный режим", theme === "dark");
  await ensureProfileMenu(page, false);
  if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
  else await expect(page.locator("html")).not.toHaveClass(/dark/);

  await referencePage.setViewportSize({ width: 1280, height: 900 });
  await referencePage.goto(`${DESIGN_REFERENCE_URL}${surface.referencePath}`);
  await expect(referencePage.locator(".app")).toBeVisible();
  await setReferenceTheme(referencePage, theme);

  if (surface.setup === "lead-list") {
    await setPressed(referencePage.locator('.view-switch button[title="Список"]'), true);
  } else if (surface.setup === "customers-tiles" || surface.setup === "customers-table") {
    await expect(page.locator(".crm-customers-page--new")).toBeVisible();
    const layout = surface.setup === "customers-table" ? "table" : "tiles";
    const crmLayoutGroup = page.getByRole("group", { name: "Представление клиентов" });
    const crmTilesToggle = crmLayoutGroup.getByRole("button", { name: "Плитки" });
    const crmTableToggle = crmLayoutGroup.getByRole("button", { name: "Таблица" });
    const referenceTilesToggle = referencePage.locator('.view-switch button[title="Плитки"]');
    const referenceTableToggle = referencePage.locator('.view-switch button[title="Таблица"]');
    for (const toggle of [
      crmTilesToggle,
      crmTableToggle,
      referenceTilesToggle,
      referenceTableToggle,
    ]) {
      await expect(toggle).toBeVisible();
    }
    const crmSelectedToggle = layout === "tiles" ? crmTilesToggle : crmTableToggle;
    const crmUnselectedToggle = layout === "tiles" ? crmTableToggle : crmTilesToggle;
    const referenceSelectedToggle =
      layout === "tiles" ? referenceTilesToggle : referenceTableToggle;
    const referenceUnselectedToggle =
      layout === "tiles" ? referenceTableToggle : referenceTilesToggle;
    await setPressed(crmSelectedToggle, true);
    await expect(crmUnselectedToggle).toHaveAttribute("aria-pressed", "false");
    await setPressed(referenceSelectedToggle, true);
    await expect(referenceUnselectedToggle).toHaveAttribute("aria-pressed", "false");
  }

  await expect(page.locator(surface.crmReady).first()).toBeVisible();
  await expect(referencePage.locator(surface.referenceReady).first()).toBeVisible();

  switch (surface.id) {
    case "lead-list":
      await expect(page.locator(".crm-lead-list__row").first()).toBeVisible();
      await expect(referencePage.locator(".leads-table tbody tr").first()).toBeVisible();
      break;
    case "lead-record":
      await expect(page.getByRole("textbox", { name: "Название лида" })).toHaveValue(
        "Тестовый клиент 161",
      );
      break;
    case "customers-tiles":
      await expect(page.locator(".crm-customer-tile--new").first()).toBeVisible();
      await expect(
        referencePage.locator(".client-tile:not(.client-tile--skeleton)").first(),
      ).toBeVisible();
      break;
    case "customers-table":
      await expect(page.locator(".crm-customers-table tbody tr").first()).toBeVisible();
      await expect(referencePage.locator(".table-wrap .cell-company__name").first()).toBeVisible();
      break;
    case "shipments-list":
      await expect(page.getByRole("link", { name: "PW-161" })).toBeVisible();
      await expect(referencePage.locator(".shipments-table a.table-link").first()).toBeVisible();
      break;
    case "shipment-record":
      await expect(page.getByRole("textbox", { name: "Номер заявки" })).toHaveValue("PW-161");
      await expect(referencePage.locator(".ship-grid")).toBeVisible();
      break;
    case "accounting":
      await expect(page.locator("[data-accounting-preview]")).toHaveCount(5);
      await expect(referencePage.locator(".kpi-grid .kpi")).toHaveCount(5);
      break;
    case "admin-users":
      await expect(page.locator('[data-admin-table="users"] tbody tr').first()).toBeVisible();
      await expect(referencePage.locator(".admin-content tbody tr").first()).toBeVisible();
      break;
    case "admin-accountants":
      await expect(page.locator('[data-admin-table="accountants"] tbody tr').first()).toBeVisible();
      await expect(page.locator('[data-admin-table="accountants"] tbody')).not.toContainText(
        "Загрузка бухгалтеров",
      );
      await expect(referencePage.locator(".admin-content tbody tr").first()).toBeVisible();
      break;
    case "admin-security":
      await expect(page.locator('[data-admin-table="attempts"] tbody')).not.toContainText(
        "Загрузка попыток входа",
      );
      await expect(page.locator(".nv-admin-security__query-status")).toHaveCount(0);
      await expect(referencePage.locator(".admin-content")).toContainText("Бэкапы");
      break;
  }
}

async function readSurfaceMetrics(
  page: Page,
  isReference: boolean,
  regionSelector: string,
): Promise<SurfaceMetrics> {
  return page.evaluate(
    ({ reference, selector }) => {
      const box = (query: string): SurfaceBox | null => {
        const element = document.querySelector<HTMLElement>(query);
        if (!element) return null;
        const rect = element.getBoundingClientRect();
        const style = getComputedStyle(element);
        return {
          x: Math.round(rect.x * 100) / 100,
          y: Math.round(rect.y * 100) / 100,
          width: Math.round(rect.width * 100) / 100,
          height: Math.round(rect.height * 100) / 100,
          background: style.backgroundColor,
          gap: style.columnGap,
          display: style.display,
          flexDirection: style.flexDirection,
          scrollWidth: element.scrollWidth,
          clientWidth: element.clientWidth,
        };
      };
      const region = document.querySelector<HTMLElement>(selector);
      if (!region) throw new Error(`Не найден блок для сравнения: ${selector}`);
      const titleSelector = reference
        ? ".topbar__title"
        : ".nv-control-panel__title, .nv-admin-page__breadcrumb";
      const theme = reference
        ? (document.documentElement.dataset.theme ?? "light")
        : document.documentElement.classList.contains("dark")
          ? "dark"
          : "light";
      return {
        viewport: { width: window.innerWidth, height: window.innerHeight },
        documentWidth: document.documentElement.scrollWidth,
        bodyWidth: document.body.scrollWidth,
        rootFontSize: getComputedStyle(document.documentElement).fontSize,
        shell: box(reference ? ".app" : ".crm-app-shell"),
        sidebar: box(reference ? ".sidebar" : ".nv-shell-sidebar"),
        topbar: box(reference ? ".topbar" : ".nv-shell-topbar-user"),
        region: box(selector),
        rowCount: region.querySelectorAll("tbody tr").length,
        itemCount: region.querySelectorAll(
          ".crm-customer-tile--new, .client-tile, [data-accounting-preview]",
        ).length,
        title: document.querySelector(titleSelector)?.textContent?.trim() ?? "",
        theme,
      };
    },
    { reference: isReference, selector: regionSelector },
  );
}

async function apply125TextScale(page: Page, selectors: string[]): Promise<TextScaleResult> {
  const result = await page.evaluate(async (sampleSelectors) => {
    const scale = 1.25;
    const root = document.documentElement;
    const rootMarker = "data-task10-root-font-before";
    const rootInlineMarker = "data-task10-root-inline-font-before";
    const textMarker = "data-task10-font-before";
    const inlineMarker = "data-task10-inline-font-before";
    const restoreInlineFont = (element: HTMLElement, marker: string) => {
      const serialized = element.getAttribute(marker);
      if (serialized === null) return;
      const original = JSON.parse(serialized) as { value: string; priority: string };
      if (original.value) element.style.setProperty("font-size", original.value, original.priority);
      else element.style.removeProperty("font-size");
      element.removeAttribute(marker);
    };

    for (const element of document.querySelectorAll<HTMLElement>(`[${textMarker}]`)) {
      restoreInlineFont(element, inlineMarker);
      element.removeAttribute(textMarker);
    }
    restoreInlineFont(root, rootInlineMarker);
    root.removeAttribute(rootMarker);
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    const rootFontSizeBefore = getComputedStyle(root).fontSize;
    root.setAttribute(rootMarker, rootFontSizeBefore);
    root.setAttribute(
      rootInlineMarker,
      JSON.stringify({
        value: root.style.getPropertyValue("font-size"),
        priority: root.style.getPropertyPriority("font-size"),
      }),
    );

    const textElements = Array.from(document.body.querySelectorAll<HTMLElement>("*"))
      .filter((element) => {
        if (element.closest("svg, script, style")) return false;
        const hasText =
          Boolean(element.textContent?.trim()) || /^(INPUT|TEXTAREA|SELECT)$/.test(element.tagName);
        return hasText && Number.parseFloat(getComputedStyle(element).fontSize) > 0;
      })
      .map((element) => {
        const beforeText = getComputedStyle(element).fontSize;
        element.setAttribute(textMarker, beforeText);
        element.setAttribute(
          inlineMarker,
          JSON.stringify({
            value: element.style.getPropertyValue("font-size"),
            priority: element.style.getPropertyPriority("font-size"),
          }),
        );
        return { element, before: Number.parseFloat(beforeText) };
      });

    root.style.setProperty("font-size", "125%", "important");
    for (const { element, before } of textElements) {
      element.style.setProperty("font-size", `${before * scale}px`, "important");
    }
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
    );

    const samples = sampleSelectors.flatMap((selector) => {
      const element = Array.from(document.querySelectorAll<HTMLElement>(selector)).find(
        (candidate) => candidate.getBoundingClientRect().width > 0,
      );
      if (!element) return [];
      const before = element.getAttribute(textMarker);
      if (!before) return [];
      return [
        {
          selector,
          before,
          after: getComputedStyle(element).fontSize,
        },
      ];
    });
    return {
      scale,
      rootFontSizeBefore,
      rootFontSizeAfter: getComputedStyle(root).fontSize,
      scaledElementCount: textElements.length,
      samples,
    };
  }, selectors);

  expect(Number.parseFloat(result.rootFontSizeAfter)).toBeCloseTo(
    Number.parseFloat(result.rootFontSizeBefore) * 1.25,
    1,
  );
  expect(result.scaledElementCount).toBeGreaterThan(0);
  expect(result.samples.length).toBeGreaterThan(0);
  for (const sample of result.samples) {
    expect(Number.parseFloat(sample.after)).toBeCloseTo(Number.parseFloat(sample.before) * 1.25, 1);
  }
  return result;
}

async function readTextClipping(page: Page, sampleSelectors: string[]): Promise<TextClipping[]> {
  return page.evaluate(
    ({ semanticSelectors, visualSelectors }) => {
      const selectors = [...semanticSelectors, ...visualSelectors];
      const elements = new Set(
        selectors.flatMap((selector) =>
          Array.from(document.querySelectorAll<HTMLElement>(selector)),
        ),
      );
      return Array.from(elements)
        .flatMap((element) => {
          const style = getComputedStyle(element);
          const rect = element.getBoundingClientRect();
          if (
            rect.width === 0 ||
            rect.height === 0 ||
            style.display === "none" ||
            style.visibility === "hidden"
          ) {
            return [];
          }
          const clamp = style.getPropertyValue("-webkit-line-clamp");
          const intentionalEllipsis =
            style.textOverflow === "ellipsis" ||
            (clamp !== "" && clamp !== "none" && clamp !== "0");
          if (intentionalEllipsis) return [];
          const clipsHorizontally =
            ["hidden", "clip"].includes(style.overflowX) &&
            element.scrollWidth > element.clientWidth + 1;
          const clipsVertically =
            ["hidden", "clip"].includes(style.overflowY) &&
            element.scrollHeight > element.clientHeight + 1;
          if (!clipsHorizontally && !clipsVertically) return [];
          return [
            {
              tag: element.tagName.toLowerCase(),
              className: typeof element.className === "string" ? element.className : "",
              text: element.textContent?.replace(/\s+/g, " ").trim().slice(0, 90) ?? "",
              client: [element.clientWidth, element.clientHeight] as [number, number],
              scroll: [element.scrollWidth, element.scrollHeight] as [number, number],
              overflow: [style.overflowX, style.overflowY] as [string, string],
            },
          ];
        })
        .slice(0, 8);
    },
    { semanticSelectors: [...TEXT_CLIP_CHECK_SELECTORS], visualSelectors: sampleSelectors },
  );
}

async function readKanbanCardContent(page: Page, reference: boolean): Promise<KanbanCardContent> {
  const titleSelector = reference ? ".lead-card__link" : ".crm-lead-card__title";
  const contactSelector = reference ? ".lead-card__sub" : ".crm-lead-card__contact";
  const linkSelector = reference ? ".lead-card__link" : ".crm-lead-card__link";
  const titleElement = page.locator(titleSelector).first();
  const contactElement = page.locator(contactSelector).first();
  const link = page.locator(linkSelector).first();

  await expect(titleElement).toBeVisible();
  await expect(contactElement).toBeVisible();
  await expect(link).toBeVisible();
  const title = (await titleElement.innerText()).replace(/\s+/g, " ").trim();
  const contact = (await contactElement.innerText()).replace(/\s+/g, " ").trim();
  expect(title).not.toBe("");
  expect(contact).not.toBe("");
  await expect(page.getByRole("link", { name: title, exact: false })).toBeVisible();
  if (!reference) {
    await expect(page.getByRole("link", { name: contact, exact: false })).toBeVisible();
  }

  const contactExposedToAccessibilityTree = await contactElement.evaluate((element) => {
    const hiddenAncestor = element.closest('[aria-hidden="true"], [hidden], [inert]');
    let current: Element | null = element;
    let visuallyExposed = true;
    while (current && current !== document.body) {
      const style = getComputedStyle(current);
      if (style.display === "none" || style.visibility === "hidden") {
        visuallyExposed = false;
        break;
      }
      current = current.parentElement;
    }
    return !hiddenAncestor && visuallyExposed && Boolean(element.textContent?.trim());
  });
  expect(contactExposedToAccessibilityTree).toBe(true);
  const linkAccessibleSnapshot = await link.ariaSnapshot();
  expect(linkAccessibleSnapshot).toContain(title);
  if (!reference) expect(linkAccessibleSnapshot).toContain(contact);

  return {
    title,
    contact,
    linkAccessibleSnapshot,
    contactExposedToAccessibilityTree,
  };
}

function geometryDelta(crm: SurfaceMetrics, reference: SurfaceMetrics) {
  const delta = (left: SurfaceBox | null, right: SurfaceBox | null, key: "width" | "height") =>
    left && right ? Math.round((left[key] - right[key]) * 100) / 100 : null;
  return {
    shellWidth: delta(crm.shell, reference.shell, "width"),
    sidebarWidth: delta(crm.sidebar, reference.sidebar, "width"),
    topbarHeight: delta(crm.topbar, reference.topbar, "height"),
    regionWidth: delta(crm.region, reference.region, "width"),
    regionHeight: delta(crm.region, reference.region, "height"),
  };
}

async function capturePairedSurfaceMatrix(
  page: Page,
  referencePage: Page,
  testInfo: TestInfo,
): Promise<PairedSurfaceCase[]> {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/crm");
  await expect(page.locator(".crm-app-shell")).toBeVisible();
  await setProfileSwitch(page, "Новый вид", true);
  await ensureProfileMenu(page, false);
  await setProfileSwitch(page, "Тёмный режим", true);
  await ensureProfileMenu(page, false);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator("html")).toHaveClass(/dark/);

  await referencePage.setViewportSize({ width: 1280, height: 900 });
  await referencePage.goto(`${DESIGN_REFERENCE_URL}/crm`);
  await expect(referencePage.locator(".app")).toBeVisible();
  await setReferenceTheme(referencePage, "dark");

  const cases: PairedSurfaceCase[] = [];
  for (const surface of PAIRED_SURFACES) {
    for (const theme of PAIRED_THEMES) {
      await preparePairedSurface(page, referencePage, surface, theme);
      const standardViewports = surface.card
        ? [...SCREEN_VIEWPORTS, ...TEXT_STRESS_VIEWPORTS]
        : [...SCREEN_VIEWPORTS];

      for (const viewport of standardViewports) {
        await page.setViewportSize(viewport);
        await referencePage.setViewportSize(viewport);
        const suffix = `${theme}-${viewport.width}x${viewport.height}-100`;
        await capture(page, testInfo, `surface-${surface.id}-crm-${suffix}`);
        await capture(referencePage, testInfo, `surface-${surface.id}-reference-${suffix}`, false);
        const crmMetrics = await readSurfaceMetrics(page, false, surface.crmRegion);
        const referenceMetrics = await readSurfaceMetrics(
          referencePage,
          true,
          surface.referenceRegion,
        );
        expect(crmMetrics.viewport).toEqual(referenceMetrics.viewport);
        expect(crmMetrics.theme).toBe(theme);
        expect(referenceMetrics.theme).toBe(theme);
        cases.push({
          surface: surface.id,
          theme,
          viewport,
          textScale: 1,
          metrics: { crm: crmMetrics, reference: referenceMetrics },
          geometryDelta: geometryDelta(crmMetrics, referenceMetrics),
          dataNote: surface.dataNote,
        });
      }

      for (const viewport of TEXT_STRESS_VIEWPORTS) {
        await page.setViewportSize(viewport);
        await referencePage.setViewportSize(viewport);
        const crmTextScale = await apply125TextScale(page, surface.crmTextSelectors);
        const referenceTextScale = await apply125TextScale(
          referencePage,
          surface.referenceTextSelectors,
        );
        const suffix = `${theme}-${viewport.width}x${viewport.height}-text-125`;
        await capture(page, testInfo, `surface-${surface.id}-crm-${suffix}`);
        await capture(referencePage, testInfo, `surface-${surface.id}-reference-${suffix}`, false);
        const crmClipping = await readTextClipping(page, surface.crmTextSelectors);
        const referenceClipping = await readTextClipping(
          referencePage,
          surface.referenceTextSelectors,
        );
        expect(
          crmClipping,
          `Обрезанный текст CRM на экране ${surface.id} в теме ${theme} при ${viewport.width}px и увеличении 125%`,
        ).toEqual([]);
        const crmMetrics = await readSurfaceMetrics(page, false, surface.crmRegion);
        const referenceMetrics = await readSurfaceMetrics(
          referencePage,
          true,
          surface.referenceRegion,
        );
        expect(crmMetrics.viewport).toEqual(referenceMetrics.viewport);
        expect(crmMetrics.theme).toBe(theme);
        expect(referenceMetrics.theme).toBe(theme);
        cases.push({
          surface: surface.id,
          theme,
          viewport,
          textScale: 1.25,
          metrics: { crm: crmMetrics, reference: referenceMetrics },
          geometryDelta: geometryDelta(crmMetrics, referenceMetrics),
          textScaleMetrics: { crm: crmTextScale, reference: referenceTextScale },
          clippedText: { crm: crmClipping, reference: referenceClipping },
          dataNote: surface.dataNote,
        });
      }
    }
  }
  return cases;
}

test("артефакты и геометрическая сверка CRM с закреплённым макетом", async ({ page }, testInfo) => {
  test.skip(!DESIGN_REFERENCE_URL, "Сервер закреплённого макета настраивает browser job CI");
  test.setTimeout(600_000);

  // Сам переход /crm2 проходит настоящий RequireAuth и после входа оставляет
  // человека на живой /crm, выбрав его профильный вид.
  trackPageRequests(page);
  const externalFontRequests = new Set<string>();
  page.on("request", (request) => {
    const hostname = new URL(request.url()).hostname;
    if (hostname === "fonts.googleapis.com" || hostname === "fonts.gstatic.com") {
      externalFontRequests.add(request.url());
    }
  });

  await page.goto("/crm2");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/crm$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator(".crm-app-shell")).toHaveAttribute("data-shell-mode", "new");
  await expect(page.locator(".crm-kanban-renderer")).toBeVisible();
  await expect(page.getByTestId("kanban-column-1")).toBeVisible();
  await expect(page.locator(".crm-lead-card").first()).toBeVisible();

  const referencePage = await page.context().newPage();
  const referenceOrigin = new URL(DESIGN_REFERENCE_URL!).origin;
  expect(new URL(page.url()).origin).not.toBe(referenceOrigin);
  expect(await page.evaluate(() => window.localStorage.getItem("crm.role"))).not.toBe("admin");
  // Это исключительно локальная демо-роль reference-макета. Скрипт страницы
  // пишет её только на origin закреплённого reference и не меняет CRM storage,
  // CRM-код, backend, проверки доступа или production.
  await referencePage.addInitScript((origin) => {
    if (window.location.origin === origin) window.localStorage.setItem("crm.role", "admin");
  }, referenceOrigin);
  // Оригинальный mock index.html подключает Google Fonts. Блокируем только
  // эти запросы на изолированной странице макета: браузерная сверка остаётся
  // воспроизводимой и не расширяет сетевые обращения приложения.
  await referencePage.route(/^https:\/\/fonts\.(?:googleapis\.com|gstatic\.com)\//, (route) =>
    route.abort(),
  );
  await referencePage.setViewportSize({ width: 1280, height: 900 });
  await referencePage.goto(`${DESIGN_REFERENCE_URL}/admin`);
  await expect(referencePage.locator(".app")).toBeVisible();
  await expect(referencePage.locator(".admin-layout")).toBeVisible();
  await expect(referencePage.locator(".admin-content table")).toBeVisible();
  expect(await referencePage.evaluate(() => window.localStorage.getItem("crm.role"))).toBe("admin");
  await referencePage.goto(`${DESIGN_REFERENCE_URL}/crm`);
  await expect(referencePage.locator(".app")).toBeVisible();
  await expect(referencePage.locator(".col").first()).toBeVisible();
  await expect(referencePage.locator(".lead-card").first()).toBeVisible();

  const report: {
    view: UiView;
    theme: Theme;
    metrics: { crm: VisualMetrics; reference?: VisualMetrics };
  }[] = [];

  for (const view of ["old", "new"] as const satisfies readonly UiView[]) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setProfileSwitch(page, "Новый вид", view === "new");
    await ensureProfileMenu(page, false);
    await expect(page.locator("html")).toHaveAttribute("data-ui", view);
    await expect(page.locator(".crm-app-shell")).toHaveAttribute(
      "data-shell-mode",
      view === "new" ? "new" : "legacy",
    );

    for (const theme of ["light", "dark"] as const satisfies readonly Theme[]) {
      await page.setViewportSize({ width: 1280, height: 900 });
      await setProfileSwitch(page, "Тёмный режим", theme === "dark");
      await ensureProfileMenu(page, false);
      if (theme === "dark") await expect(page.locator("html")).toHaveClass(/dark/);
      else await expect(page.locator("html")).not.toHaveClass(/dark/);

      if (view === "new") {
        // Предыдущая матрица заканчивается на 390 px, где переключатель темы скрыт.
        await referencePage.setViewportSize({ width: 1280, height: 900 });
        await setReferenceTheme(referencePage, theme);
      }

      for (const viewport of VIEWPORTS) {
        await page.setViewportSize(viewport);
        await expect(page.getByTestId("kanban-column-1")).toBeVisible();
        await expect(page.locator(".crm-lead-card").first()).toBeVisible();
        const crmName = `crm-board-${view}-${theme}-${viewport.width}x${viewport.height}`;
        await capture(page, testInfo, crmName);

        if (view === "new") {
          await referencePage.setViewportSize(viewport);
          await expect(referencePage.locator(".col").first()).toBeVisible();
          await expect(referencePage.locator(".lead-card").first()).toBeVisible();
          const referenceName = `reference-board-${theme}-${viewport.width}x${viewport.height}`;
          await capture(referencePage, testInfo, referenceName, false, ".board");
          const crmMetrics = await readVisualMetrics(page, false);
          const referenceMetrics = await readVisualMetrics(referencePage, true);
          expect(crmMetrics.viewport).toEqual(referenceMetrics.viewport);
          expect(crmMetrics.theme).toBe(theme);
          expect(referenceMetrics.theme).toBe(theme);
          expect(crmMetrics.column?.width).toBe(258);
          expect(crmMetrics.card).not.toBeNull();
          expect(referenceMetrics.card).not.toBeNull();
          if (viewport.width > 900) {
            expect(crmMetrics.sidebar?.width).toBe(228);
            expect(referenceMetrics.sidebar?.width).toBe(228);
          } else {
            expect(crmMetrics.sidebar?.width).toBe(288);
            // compact.css подключается позже мобильного правила оболочки макета и побеждает в каскаде.
            expect(referenceMetrics.sidebar?.width).toBe(228);
          }
          // Итоговый порядок CSS оставляет доску макета сеткой с колонкой 258 px,
          // в том числе на узких экранах; CRM сохраняет такую ширину в flex-ряду.
          expect(referenceMetrics.column?.width).toBe(258);
          expect(referenceMetrics.board?.display).toBe("grid");
          expect(crmMetrics.board?.display).toBe("flex");
          expect(crmMetrics.board?.flexDirection).toBe("row");
          report.push({ view, theme, metrics: { crm: crmMetrics, reference: referenceMetrics } });
        } else {
          report.push({ view, theme, metrics: { crm: await readVisualMetrics(page, false) } });
        }
      }
    }
  }

  const kanbanTextStressCases: KanbanTextStressCase[] = [];
  for (const theme of PAIRED_THEMES) {
    await page.setViewportSize({ width: 1280, height: 900 });
    await setProfileSwitch(page, "Новый вид", true);
    await ensureProfileMenu(page, false);
    await setProfileSwitch(page, "Тёмный режим", theme === "dark");
    await ensureProfileMenu(page, false);
    await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
    await referencePage.setViewportSize({ width: 1280, height: 900 });
    await setReferenceTheme(referencePage, theme);

    for (const viewport of TEXT_STRESS_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await referencePage.setViewportSize(viewport);
      await expect(page.locator(".crm-lead-card").first()).toBeVisible();
      await expect(referencePage.locator(".lead-card").first()).toBeVisible();
      const crmTextScale = await apply125TextScale(page, [...KANBAN_TEXT_SELECTORS]);
      const referenceTextScale = await apply125TextScale(referencePage, [
        ...REFERENCE_KANBAN_TEXT_SELECTORS,
      ]);
      expect(crmTextScale.samples.map((sample) => sample.selector)).toEqual([
        ...KANBAN_TEXT_SELECTORS,
      ]);
      expect(referenceTextScale.samples.map((sample) => sample.selector)).toEqual([
        ...REFERENCE_KANBAN_TEXT_SELECTORS,
      ]);

      const crmName = `crm-board-new-${theme}-${viewport.width}x${viewport.height}-kanban-text-125`;
      const referenceName = `reference-board-${theme}-${viewport.width}x${viewport.height}-kanban-text-125`;
      await capture(page, testInfo, crmName);
      await capture(referencePage, testInfo, referenceName, false, ".board");
      const crmClipping = await readTextClipping(page, [...KANBAN_TEXT_SELECTORS]);
      const referenceClipping = await readTextClipping(referencePage, [
        ...REFERENCE_KANBAN_TEXT_SELECTORS,
      ]);
      expect(
        crmClipping,
        `Обрезанный текст CRM kanban при 125%, ${theme}, ${viewport.width}×${viewport.height}`,
      ).toEqual([]);
      const crmCardContent = await readKanbanCardContent(page, false);
      const referenceCardContent = await readKanbanCardContent(referencePage, true);
      const crmMetrics = await readVisualMetrics(page, false);
      const referenceMetrics = await readVisualMetrics(referencePage, true);
      expect(crmMetrics.theme).toBe(theme);
      expect(referenceMetrics.theme).toBe(theme);
      kanbanTextStressCases.push({
        theme,
        viewport,
        textScaleMetrics: { crm: crmTextScale, reference: referenceTextScale },
        metrics: { crm: crmMetrics, reference: referenceMetrics },
        clippedText: { crm: crmClipping, reference: referenceClipping },
        cardContent: { crm: crmCardContent, reference: referenceCardContent },
      });
    }
  }

  // Перезагрузка удаляет временные inline-стили предыдущего текста 125% перед
  // отдельным стресс-тестом корневого rem-размера.
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.reload();
  await expect(page.locator(".crm-kanban-renderer")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expect(page.locator("html")).toHaveClass(/dark/);
  await referencePage.setViewportSize({ width: 1280, height: 900 });
  await referencePage.reload();
  await expect(referencePage.locator(".app")).toBeVisible();
  await setReferenceTheme(referencePage, "dark");

  // Увеличение корневого размера шрифта — стресс-режим rem-зависимой
  // геометрии. Это отдельная браузерная симуляция, не заявление о ручном
  // просмотре системного zoom владельца.
  await page.setViewportSize({ width: 390, height: 680 });
  await referencePage.setViewportSize({ width: 390, height: 680 });
  await page.addStyleTag({ content: "html { font-size: 125% !important; }" });
  await referencePage.addStyleTag({ content: "html { font-size: 125% !important; }" });
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  const scaledCrm = "crm-board-new-dark-390x680-root-font-125";
  const scaledReference = "reference-board-dark-390x680-root-font-125";
  await capture(page, testInfo, scaledCrm);
  await capture(referencePage, testInfo, scaledReference, false, ".board");
  report.push({
    view: "new",
    theme: "dark",
    metrics: {
      crm: await readVisualMetrics(page, false),
      reference: await readVisualMetrics(referencePage, true),
    },
  });

  const pairedSurfaceCases = await capturePairedSurfaceMatrix(page, referencePage, testInfo);
  const expectedCasesPerTheme = PAIRED_SURFACES.reduce(
    (count, surface) =>
      count +
      SCREEN_VIEWPORTS.length +
      (surface.card ? TEXT_STRESS_VIEWPORTS.length : 0) +
      TEXT_STRESS_VIEWPORTS.length,
    0,
  );
  const expectedSurfaceCaseCount = expectedCasesPerTheme * PAIRED_THEMES.length;
  expect(pairedSurfaceCases).toHaveLength(expectedSurfaceCaseCount);
  expect(kanbanTextStressCases).toHaveLength(PAIRED_THEMES.length * TEXT_STRESS_VIEWPORTS.length);
  expect([...externalFontRequests]).toEqual([]);

  const reportPath = testInfo.outputPath("task10-visual-matrix.json");
  const reportBody = JSON.stringify(
    {
      designReference: "Roses1s/rebrand@e256bad819a456c07bc2b39baa459dde61288227",
      target: "Рабочая ветка Roses1s/crm, задание 10",
      comparison:
        "Парные скриншоты на заданных ширинах и сравнение итоговой геометрии; порог попиксельного различия не задан.",
      knownResponsiveDifference:
        "При ширине до 680px в закреплённом макете сохраняется сетка с колонкой 258px (раннее мобильное правило не побеждает в каскаде); CRM оставляет горизонтальный flex-ряд с колонкой 258px. Боковая панель макета имеет ширину 228px при ширине окна до 900px, CRM использует мобильную панель 288px. Поведение предыдущих заданий 2/3 не менялось.",
      fontRequests: {
        crmGoogleFonts: [...externalFontRequests],
        referenceGoogleFonts: "запросы заблокированы для воспроизводимого локального снимка",
      },
      textScale:
        "125% — браузерная симуляция увеличенного текста; системный масштаб/zoom и ручная визуальная приёмка владельцем отдельно не проверялись.",
      boardCases: report,
      kanbanTextStress: {
        viewports: TEXT_STRESS_VIEWPORTS,
        cases: kanbanTextStressCases,
      },
      pairedSurfaceMatrix: {
        themes: PAIRED_THEMES,
        standardViewports: SCREEN_VIEWPORTS,
        cardViewportsBelow700px: TEXT_STRESS_VIEWPORTS,
        textStressViewports: TEXT_STRESS_VIEWPORTS,
        cases: pairedSurfaceCases,
      },
    },
    null,
    2,
  );
  await writeFile(reportPath, `${reportBody}\n`, "utf8");
  await testInfo.attach("task10-visual-matrix.json", {
    path: reportPath,
    contentType: "application/json",
  });
  await referencePage.close();
});

test("карточка заявки не расширяет мобильный viewport при 390×680", async ({ page }, testInfo) => {
  test.skip(!DESIGN_REFERENCE_URL, "Сервер закреплённого макета настраивает browser job CI");
  test.setTimeout(90_000);
  trackPageRequests(page);

  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/crm2");
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/crm$/);
  await expect(page.locator(".crm-app-shell")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");

  const referencePage = await page.context().newPage();
  await referencePage.route(/^https:\/\/fonts\.(?:googleapis\.com|gstatic\.com)\//, (route) =>
    route.abort(),
  );
  const surface = PAIRED_SURFACES.find((candidate) => candidate.id === "shipment-record");
  if (!surface) throw new Error("Paired surface shipment-record не настроена");

  for (const theme of PAIRED_THEMES) {
    await preparePairedSurface(page, referencePage, surface, theme);
    await page.setViewportSize({ width: 390, height: 680 });
    await referencePage.setViewportSize({ width: 390, height: 680 });
    const layoutTransition = await capture(
      page,
      testInfo,
      `shipment-record-crm-${theme}-390x680-100`,
    );
    await testInfo.attach(`shipment-record-crm-${theme}-layout-transition.json`, {
      body: Buffer.from(JSON.stringify(layoutTransition, null, 2)),
      contentType: "application/json",
    });
    if (
      layoutTransition &&
      layoutTransition.before.documentWidth > layoutTransition.before.viewportWidth + 1
    ) {
      expect(
        layoutTransition.before.shell.animations.some(
          (animation) => animation.property === "padding-left",
        ),
        `Предварительный overflow ${theme} произошёл без анимации padding-left оболочки: ${JSON.stringify(layoutTransition)}`,
      ).toBe(true);
      expect(layoutTransition.after.documentWidth).toBeLessThanOrEqual(
        layoutTransition.after.viewportWidth + 1,
      );
    }
  }

  await referencePage.close();
});
