import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, type RenderOptions } from "@testing-library/react";
import { afterEach } from "vitest";
import type { ReactElement, ReactNode } from "react";
import { createMemoryRouter, MemoryRouter, RouterProvider } from "react-router-dom";
import { UiViewTestProvider, type UiView } from "@/shared/lib/ui-view";

let selectedTestUiView: UiView | undefined;

/** Явно выбирает оставленную legacy-разметку только внутри тестов. */
export function setTestUiView(view: UiView | undefined): void {
  selectedTestUiView = view;
}

afterEach(() => {
  selectedTestUiView = undefined;
});

function withTestUiView(children: ReactNode, explicitView?: UiView): ReactNode {
  const view = explicitView ?? selectedTestUiView;
  return view ? <UiViewTestProvider view={view}>{children}</UiViewTestProvider> : children;
}

/**
 * Обёртка для тестов: маршрутизация и кеш запросов, как в приложении.
 * Повторы отключены — иначе упавший запрос заставляет тест ждать впустую.
 * `uiView` нужен только для регрессий сохранённой legacy-разметки.
 */
export function renderWithProviders(
  ui: ReactElement,
  { route = "/", uiView, ...options }: RenderOptions & { route?: string; uiView?: UiView } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });

  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={client}>
        <MemoryRouter initialEntries={[route]}>{withTestUiView(children, uiView)}</MemoryRouter>
      </QueryClientProvider>
    );
  }

  return render(ui, { wrapper: Wrapper, ...options });
}

/** Для тестов форм, которым нужен настоящий data-router blocker. */
export function renderWithDataRouter(
  ui: ReactElement,
  { route = "/", uiView, ...options }: RenderOptions & { route?: string; uiView?: UiView } = {},
) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  const router = createMemoryRouter([{ path: "*", element: ui }], {
    initialEntries: [route],
  });

  const view = render(
    withTestUiView(
      <QueryClientProvider client={client}>
        <RouterProvider router={router} />
      </QueryClientProvider>,
      uiView,
    ) as ReactElement,
    options,
  );
  return { ...view, router, client };
}
