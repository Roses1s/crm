import { DndContext } from "@dnd-kit/core";
import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { LeadCard, LeadCardBody } from "@/features/crm/board/LeadCard";
import { StarRating } from "@/features/crm/board/StarRating";
import { renderWithProviders } from "@/test/utils";
import type { Lead } from "@/shared/types";

const LEAD = {
  id: 1,
  name: "ООО «Уралпромснаб»",
  inn: "7451234565",
  logist_contact: "Громов Сергей",
  priority: 2,
  stage_id: 1,
  tags: [{ id: 1, name: "Крупный клиент", color: "#1e8449" }],
  assigned_to_email: "manager@crmdetroid.ru",
  updated_at: "2026-10-01T10:00:00+03:00",
} as unknown as Lead;

describe("Карточка лида на канбане", () => {
  it("показывает название, ИНН, контакт и тег", () => {
    renderWithProviders(<LeadCardBody lead={LEAD} />);

    expect(screen.getByRole("heading", { name: /Уралпромснаб/ })).toBeInTheDocument();
    expect(screen.getByText(/7451234565/)).toBeInTheDocument();
    expect(screen.getByText("Громов Сергей")).toBeInTheDocument();
    const tag = screen.getByText("Крупный клиент");
    expect(tag).toBeInTheDocument();
    // Цвет тега теперь произвольный HEX — пилюля красится инлайн-стилем,
    // посчитанным из HEX (HSL), а не фиксированным Tailwind-классом.
    // jsdom нормализует hsl() в rgb() при сохранении атрибута — проверяем
    // сам факт инлайн-раскраски, а не конкретные числа.
    const style = tag.parentElement?.getAttribute("style") ?? "";
    expect(style).toMatch(/background-color: rgb\(/);
    expect(style).toMatch(/color: rgb\(/);
  });

  it("новая карточка целиком открывает лид, не показывает ИНН и не рисует меню", () => {
    const { container } = renderWithProviders(
      <DndContext>
        <LeadCard lead={LEAD} newView />
      </DndContext>,
      { route: "/crm" },
    );

    expect(container.querySelector(".crm-lead-card__drag--new")).toBeInTheDocument();
    expect(container.querySelector(".crm-lead-card--new")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Уралпромснаб/ })).toHaveAttribute(
      "href",
      "/crm/leads/1",
    );
    expect(screen.queryByText(/7451234565/)).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Меню карточки" })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Приоритет 2" })).toBeVisible();
  });

  it("новая карточка не показывает ИНН и сохраняет контакт, тег, приоритет и ответственного", () => {
    renderWithProviders(<LeadCardBody lead={LEAD} newView />);

    expect(screen.getByRole("heading", { name: LEAD.name })).toBeVisible();
    expect(screen.queryByText(/7451234565/)).not.toBeInTheDocument();
    expect(screen.getByText("Громов Сергей")).toBeVisible();
    expect(screen.getByText("Крупный клиент")).toBeVisible();
    expect(screen.getByLabelText("Приоритет: 2 из 3")).toBeVisible();
    expect(screen.getByText("MA")).toBeVisible();
  });

  it("меняет приоритет по звезде без открытия карточки", async () => {
    const user = userEvent.setup();
    const onPriorityChange = vi.fn();
    renderWithProviders(<LeadCardBody lead={LEAD} onPriorityChange={onPriorityChange} />);

    await user.click(screen.getByRole("button", { name: "Приоритет 3" }));

    expect(onPriorityChange).toHaveBeenCalledWith(3);
  });

  it("показывает предпросмотр приоритета при наведении на звезду", async () => {
    const user = userEvent.setup();
    renderWithProviders(<StarRating value={1} onChange={vi.fn()} />);

    const first = screen.getByRole("button", { name: "Приоритет 1" });
    const second = screen.getByRole("button", { name: "Приоритет 2" });
    const third = screen.getByRole("button", { name: "Приоритет 3" });
    expect(first).toHaveTextContent("★");
    expect(second).toHaveTextContent("☆");

    await user.hover(third);
    expect(first).toHaveTextContent("★");
    expect(second).toHaveTextContent("★");
    expect(third).toHaveTextContent("★");

    await user.unhover(third);
    expect(second).toHaveTextContent("☆");
    expect(third).toHaveTextContent("☆");
  });

  it("сохраняет выбранный приоритет по клику и убирает предпросмотр", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<StarRating value={1} onChange={onChange} />);

    const third = screen.getByRole("button", { name: "Приоритет 3" });
    await user.click(third);
    expect(onChange).toHaveBeenCalledWith(3);

    // После клика курсор ещё над звездой, но виджет должен показывать
    // сохранённое значение, а не предпросмотр.
    await user.unhover(third);
    expect(third).toHaveTextContent("☆");
  });

  it("снимает приоритет повторным кликом по текущей звезде", async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    renderWithProviders(<StarRating value={1} onChange={onChange} />);

    await user.click(screen.getByRole("button", { name: "Приоритет 1" }));
    expect(onChange).toHaveBeenCalledWith(0);
  });

  it("звёзды новой карточки не передают pointer и клавиши датчику перетаскивания", () => {
    const onPointerDown = vi.fn();
    const onKeyDown = vi.fn();
    renderWithProviders(<StarRating value={1} onChange={vi.fn()} newView preventDrag />);

    const star = screen.getByRole("button", { name: "Приоритет 2" });
    document.addEventListener("pointerdown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    fireEvent.pointerDown(star);
    fireEvent.keyDown(star, { key: " " });
    document.removeEventListener("pointerdown", onPointerDown);
    document.removeEventListener("keydown", onKeyDown);

    expect(onPointerDown).not.toHaveBeenCalled();
    expect(onKeyDown).not.toHaveBeenCalled();
  });

  it("не показывает часики: активности убраны из CRM", () => {
    const { container } = renderWithProviders(<LeadCardBody lead={LEAD} />);
    expect(container.querySelector(".lucide-clock-3")).toBeNull();
  });
});
