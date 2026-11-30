import { DndContext } from "@dnd-kit/core";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Column } from "@/features/crm/board/Column";
import type { Lead, Stage } from "@/shared/types";
import { renderWithProviders } from "@/test/utils";

const STAGE = {
  id: 1,
  name: "Новый",
  sequence: 1,
  color: "purple",
} as Stage;

const LEADS = [1, 2, 3].map(
  (id) =>
    ({
      id,
      name: `Лид ${id}`,
      inn: `74512345${id}5`,
      logist_contact: "Иван Петров",
      priority: 1,
      stage_id: 1,
      tags: [],
    }) as unknown as Lead,
);

const NEXT_STAGE = { id: 2, name: "В работе", sequence: 2, color: "green" } as Stage;

describe("шапка этапа канбана", () => {
  it("выравнивает счётчик с полосой прогресса и подписывает его", () => {
    renderWithProviders(
      <DndContext>
        <Column
          stage={STAGE}
          leads={LEADS}
          folded={false}
          onFold={() => undefined}
          allStages={[STAGE]}
        />
      </DndContext>,
    );

    const count = screen.getByLabelText("Лидов в этапе: 3");
    expect(count).toHaveClass("h-3", "justify-end", "leading-none");
    expect(count).toHaveTextContent("3");
  });

  it("в новом виде показывает реальный итог, пустую зону и выбор этапа-приёмника", async () => {
    const user = userEvent.setup();
    const { container } = renderWithProviders(
      <DndContext>
        <Column
          stage={STAGE}
          leads={LEADS}
          total={41}
          folded={false}
          newView
          onFold={() => undefined}
          allStages={[STAGE, NEXT_STAGE]}
        />
      </DndContext>,
    );

    expect(container.querySelector(".crm-kanban-column--new")).toBeInTheDocument();
    expect(container.querySelector(".crm-kanban-stage-summary")).toHaveTextContent("Карточек");
    expect(screen.getByLabelText("Лидов в этапе: 41")).toHaveTextContent("41");
    expect(container.querySelector(".crm-kanban-column__empty")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Меню этапа" }));
    expect(screen.getByRole("button", { name: "Цвет purple" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    await user.click(screen.getByRole("button", { name: "Удалить" }));

    const dialog = screen.getByRole("dialog", { name: "Удаление этапа" });
    expect(dialog).toHaveClass("crm-stage-delete-dialog");
    expect(dialog).not.toHaveClass("nv-modal-panel--crm-new");
    expect(dialog.parentElement).not.toHaveClass("nv-modal-backdrop--crm-new");
    expect(screen.getByText(/В этапе 41 лид/)).toBeVisible();
    expect(screen.getByRole("option", { name: "В работе" })).toHaveValue("2");
    await user.click(screen.getByRole("button", { name: "Отмена" }));
    expect(screen.queryByRole("dialog", { name: "Удаление этапа" })).not.toBeInTheDocument();
  });

  it("показывает зону сброса в новом пустом и свёрнутом этапе", () => {
    const onFold = vi.fn();
    const { container, rerender } = renderWithProviders(
      <DndContext>
        <Column
          stage={STAGE}
          leads={[]}
          total={0}
          folded={false}
          newView
          onFold={onFold}
          allStages={[STAGE]}
        />
      </DndContext>,
    );

    expect(screen.getByText("Перетащите лид сюда")).toBeVisible();
    expect(container.querySelector(".crm-kanban-column__empty")).toBeInTheDocument();

    rerender(
      <DndContext>
        <Column
          stage={STAGE}
          leads={[]}
          total={0}
          folded
          newView
          onFold={onFold}
          allStages={[STAGE]}
        />
      </DndContext>,
    );

    const folded = screen.getByRole("button", { name: /Новый \(0\)/ });
    expect(folded).toHaveClass("crm-kanban-column--new-folded");
    expect(container.querySelector(".crm-kanban-column__empty")).not.toBeInTheDocument();
    fireEvent.click(folded);
    expect(onFold).toHaveBeenCalledOnce();
  });
});
