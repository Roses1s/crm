import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import { Button } from "./button";
import { FormAlert, Field, OdooInput } from "./odoo-form";
import { FormSkeleton } from "./skeleton";
import {
  NewViewAlert,
  NewViewAvatar,
  NewViewBadge,
  NewViewEmptyState,
  NewViewTable,
} from "./new-view-primitives";

describe("основные компоненты нового вида", () => {
  it("кнопка сохраняет старый вариант по умолчанию и размечает disabled/pending/error", () => {
    render(
      <>
        <Button>Обычная</Button>
        <Button size="sm">Компактная</Button>
        <Button size="lg">Крупная</Button>
        <Button size="icon" aria-label="Иконка" />
        <Button size="pager" aria-label="Листалка" />
        <Button state="pending" disabled>
          Сохраняется
        </Button>
        <Button state="error" variant="danger">
          Ошибка
        </Button>
      </>,
    );

    expect(screen.getByRole("button", { name: "Обычная" })).toHaveClass("nv-button");
    expect(screen.getByRole("button", { name: "Обычная" })).toHaveAttribute("data-nv-size", "md");
    expect(screen.getByRole("button", { name: "Компактная" })).toHaveAttribute(
      "data-nv-size",
      "sm",
    );
    expect(screen.getByRole("button", { name: "Крупная" })).toHaveAttribute("data-nv-size", "lg");
    expect(screen.getByRole("button", { name: "Иконка" })).toHaveAttribute("data-nv-size", "icon");
    expect(screen.getByRole("button", { name: "Листалка" })).toHaveAttribute(
      "data-nv-size",
      "pager",
    );
    expect(screen.getByRole("button", { name: "Сохраняется" })).toHaveAttribute(
      "aria-busy",
      "true",
    );
    expect(screen.getByRole("button", { name: "Сохраняется" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Ошибка" })).toHaveAttribute(
      "data-nv-state",
      "error",
    );
  });

  it("подготавливает поля, предупреждения и скелетон без изменения поведения", () => {
    const { container } = render(
      <>
        <Field label="Компания" htmlFor="company">
          <OdooInput id="company" />
        </Field>
        <FormAlert tone="warning">Проверьте данные.</FormAlert>
        <FormSkeleton />
      </>,
    );

    expect(screen.getByLabelText("Компания")).toHaveClass("nv-input");
    expect(screen.getByText("Компания")).toHaveClass("nv-field__label");
    expect(screen.getByRole("alert")).toHaveClass("nv-alert", "nv-alert--warning");
    expect(container.querySelectorAll(".nv-skeleton")).toHaveLength(3);
  });

  it("таблица сохраняет семантику и принимает обычные атрибуты таблицы", () => {
    render(
      <NewViewTable aria-label="Сотрудники" className="min-w-[480px]">
        <thead>
          <tr>
            <th>Имя</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Ирина</td>
          </tr>
        </tbody>
      </NewViewTable>,
    );

    expect(screen.getByRole("table", { name: "Сотрудники" })).toHaveClass(
      "nv-table",
      "min-w-[480px]",
    );
    expect(screen.getByRole("columnheader", { name: "Имя" })).toBeInTheDocument();
  });

  it("аватар имеет единый размер, а при наличии подписи доступен скринридеру", () => {
    const { container } = render(
      <>
        <NewViewAvatar initials="ИИ" />
        <NewViewAvatar initials="АИ" size="sm" aria-label="Анна Иванова" />
        <NewViewAvatar initials="ПИ" size="xs" />
        <NewViewAvatar initials="ТП" size="table" />
        <NewViewAvatar initials="КИ" size="context" />
      </>,
    );

    const avatars = container.querySelectorAll(".nv-avatar");
    expect(avatars).toHaveLength(5);
    expect(avatars[0]).toHaveClass("nv-avatar--md");
    expect(avatars[0]).toHaveAttribute("aria-hidden", "true");
    expect(screen.getByRole("img", { name: "Анна Иванова" })).toHaveClass("nv-avatar--sm");
    expect(avatars[2]).toHaveClass("nv-avatar--xs");
    expect(avatars[3]).toHaveClass("nv-avatar--table");
    expect(avatars[4]).toHaveClass("nv-avatar--context");
  });

  it("метка применяет смысловой тон", () => {
    render(<NewViewBadge tone="success">Сохранено</NewViewBadge>);

    expect(screen.getByText("Сохранено")).toHaveClass("nv-badge", "nv-badge--success");
    expect(screen.getByText("Сохранено")).toHaveAttribute("data-tone", "success");
  });

  it("пустое состояние показывает заголовок, описание, значок и действие", () => {
    render(
      <NewViewEmptyState
        icon={<span>◎</span>}
        title="Пока записей нет"
        description="Создайте первую запись."
        action={<button type="button">Создать</button>}
      />,
    );

    expect(screen.getByRole("status")).toHaveClass("nv-empty");
    expect(screen.getByRole("heading", { name: "Пока записей нет" })).toBeInTheDocument();
    expect(screen.getByText("Создайте первую запись.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Создать" })).toBeInTheDocument();
  });

  it("пустое состояние может обойтись без необязательных блоков", () => {
    render(<NewViewEmptyState title="Нет результатов" />);

    expect(screen.getByRole("heading", { name: "Нет результатов" })).toBeInTheDocument();
    expect(screen.queryByText("◎")).not.toBeInTheDocument();
  });

  it("плашка объявления поддерживает опасный и справочный тона", () => {
    render(
      <>
        <NewViewAlert>Не удалось сохранить.</NewViewAlert>
        <NewViewAlert tone="info" role="status">
          Справка
        </NewViewAlert>
      </>,
    );

    expect(screen.getByRole("alert")).toHaveClass("nv-alert--danger");
    expect(screen.getByRole("status")).toHaveAttribute("data-tone", "info");
  });
});
