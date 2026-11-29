import { fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { Chatter } from "@/shared/ui/chatter";
import { renderWithProviders } from "@/test/utils";
import type { Attachment, TimelineEntry } from "@/shared/types";

const TIMELINE: TimelineEntry[] = [
  {
    id: 2,
    type: "note",
    author_name: "Мария Иванова",
    author_initials: "МИ",
    author_id: 7,
    body: "Договорились перезвонить завтра.\nЖдём ответ логиста.",
    field_label: null,
    old_value: null,
    new_value: null,
    is_stage_change: false,
    attachments: [],
    created_at: "2026-09-30T12:00:00+05:00",
  },
  {
    id: 1,
    type: "history",
    author_name: "Мария Иванова",
    author_initials: "МИ",
    body: "",
    field_label: "Этапы лидов",
    old_value: "Новый",
    new_value: "Перезвонить",
    author_id: 7,
    is_stage_change: false,
    attachments: [],
    created_at: "2026-09-30T11:30:00+05:00",
  },
];

describe("Лента примечаний", () => {
  it("показывает только внутренние примечания и историю в формате Odoo", () => {
    renderWithProviders(<Chatter timeline={TIMELINE} authorInitials="М" />);

    expect(screen.getByRole("button", { name: "Лог примечания" })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Отправить сообщение/i })).toBeNull();
    expect(screen.queryByText("Активность")).toBeNull();
    expect(screen.getByText("30 сентября 2026 г.")).toBeInTheDocument();
    expect(
      screen.getByText(/Договорились перезвонить завтра\.\s+Ждём ответ логиста\./),
    ).toBeInTheDocument();
    expect(screen.getByText(/\(Этапы лидов\)/)).toBeInTheDocument();
    expect(screen.getByText("Новый")).toBeInTheDocument();
    expect(screen.getByText("Перезвонить")).toBeInTheDocument();
  });

  it("использует единые токены геометрии для редактора и ленты", () => {
    renderWithProviders(<Chatter timeline={TIMELINE} authorInitials="М" />);

    expect(screen.getByTitle("Вы")).toHaveClass(
      "h-[var(--odoo-chatter-avatar-size)]",
      "w-[var(--odoo-chatter-avatar-size)]",
    );
    for (const avatar of screen.getAllByText("МИ")) {
      expect(avatar).toHaveClass(
        "h-[var(--odoo-chatter-avatar-size)]",
        "w-[var(--odoo-chatter-avatar-size)]",
      );
    }

    const logButton = screen.getByRole("button", { name: "Лог" });
    expect(logButton).toHaveClass(
      "h-[var(--odoo-chatter-log-button-height)]",
      "min-w-[var(--odoo-chatter-log-button-width)]",
    );
    expect(logButton.parentElement).toHaveStyle(
      "margin-inline-start: var(--odoo-chatter-composer-indent)",
    );
    expect(
      screen.getByRole("textbox", { name: "Текст внутреннего примечания" }).closest("form"),
    ).toHaveStyle("padding-inline: var(--odoo-chatter-panel-padding)");

    const date = screen.getByText("30 сентября 2026 г.");
    expect(date.previousElementSibling).toHaveClass("bg-odoo-chatter-divider");
    expect(date.nextElementSibling).toHaveClass("bg-odoo-chatter-divider");
  });

  it("автоматически увеличивает редактор и не показывает внутреннюю прокрутку", () => {
    renderWithProviders(<Chatter timeline={[]} authorInitials="М" />);
    const editor = screen.getByRole("textbox", { name: "Текст внутреннего примечания" });
    expect(editor).toHaveAttribute("rows", "1");
    expect(editor).toHaveClass("min-h-[var(--odoo-chatter-composer-min-height)]");
    Object.defineProperty(editor, "scrollHeight", { configurable: true, value: 138 });

    fireEvent.change(editor, { target: { value: "Длинная внутренняя запись" } });

    expect(editor).toHaveStyle({ height: "138px" });
    expect(editor).toHaveClass("resize-none", "overflow-hidden");
  });

  it("передаёт новую внутреннюю запись в обработчик", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    renderWithProviders(<Chatter timeline={[]} onSubmit={onSubmit} authorInitials="М" />);

    await user.type(
      screen.getByRole("textbox", { name: "Текст внутреннего примечания" }),
      "Уточнить ставку у перевозчика",
    );
    await user.click(screen.getByRole("button", { name: "Лог" }));

    expect(onSubmit).toHaveBeenCalledWith("Уточнить ставку у перевозчика", []);
  });

  it("растягивает кнопку отправки под надпись «Сохранение…»", () => {
    renderWithProviders(<Chatter timeline={[]} onSubmit={vi.fn()} posting authorInitials="М" />);

    const button = screen.getByRole("button", { name: "Сохранение…" });
    // Жёсткая ширина обрезала бы надпись, поэтому у кнопки только минимальная.
    expect(button).toHaveClass("min-w-[var(--odoo-chatter-log-button-width)]", "whitespace-nowrap");
    expect(button.className).not.toMatch(/(^|\s)w-\[var\(--odoo-chatter-log-button-width\)\]/);
  });

  it("прикрепляет файл к примечанию при его изменении", async () => {
    const user = userEvent.setup();
    const onUpload = vi.fn();
    renderWithProviders(
      <Chatter
        timeline={TIMELINE}
        onEditNote={vi.fn()}
        onUpload={onUpload}
        authorInitials="М"
        currentUserId={7}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Изменить примечание" }));
    const file = new File(["счёт"], "schet.pdf", { type: "application/pdf" });
    await user.upload(screen.getByLabelText("Файлы примечания"), file);

    expect(onUpload).toHaveBeenCalledWith(file, 2);
    // Поле выбора файлов есть только у записи, которую правят.
    expect(screen.getAllByLabelText("Файлы примечания")).toHaveLength(1);
  });

  it("показывает изменение и удаление только для примечания, но не для history", () => {
    renderWithProviders(
      <Chatter
        timeline={TIMELINE}
        onEditNote={vi.fn()}
        onDeleteEntry={vi.fn()}
        authorInitials="М"
        currentUserId={7}
      />,
    );

    expect(screen.getAllByRole("button", { name: "Изменить примечание" })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Удалить запись" })).toHaveLength(1);
  });

  it("не показывает правку чужого примечания (Б-11)", () => {
    renderWithProviders(
      <Chatter
        timeline={[{ ...TIMELINE[0], author_id: 8 }]}
        onEditNote={vi.fn()}
        onDeleteEntry={vi.fn()}
        authorInitials="М"
        currentUserId={7}
      />,
    );

    // Удалить запись можно, а править чужой текст — нет.
    expect(screen.queryByRole("button", { name: "Изменить примечание" })).toBeNull();
    expect(screen.getAllByRole("button", { name: "Удалить запись" })).toHaveLength(1);
  });

  it("даёт удалить запись о смене этапа, но не даёт её править", async () => {
    const user = userEvent.setup();
    const onDeleteEntry = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const stageMoved: TimelineEntry = { ...TIMELINE[1], is_stage_change: true };
    renderWithProviders(
      <Chatter
        timeline={[stageMoved]}
        onEditNote={vi.fn()}
        onDeleteEntry={onDeleteEntry}
        authorInitials="М"
      />,
    );

    expect(screen.queryByRole("button", { name: "Изменить примечание" })).toBeNull();
    await user.click(screen.getByRole("button", { name: "Удалить запись" }));

    expect(confirm).toHaveBeenCalledWith("Удалить запись о смене этапа?");
    expect(onDeleteEntry).toHaveBeenCalledWith(stageMoved);
    confirm.mockRestore();
  });

  it("новая лента сохраняет порядок, поиск, правку, удаление и вложения", async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn();
    const onEditNote = vi.fn();
    const onDeleteEntry = vi.fn();
    const onUpload = vi.fn();
    const onPreview = vi.fn();
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(true);
    const file: Attachment = {
      id: 9,
      name: "договор.pdf",
      size: 2048,
      content_type: "application/pdf",
      uploaded_by_name: "Мария Иванова",
      created_at: "2026-09-30T12:00:00+05:00",
    };
    const note: TimelineEntry = { ...TIMELINE[0]!, attachments: [file] };
    const { container } = renderWithProviders(
      <Chatter
        variant="new"
        timeline={[note, TIMELINE[1]!]}
        attachments={[file]}
        onSubmit={onSubmit}
        onEditNote={onEditNote}
        onDeleteEntry={onDeleteEntry}
        onUpload={onUpload}
        onPreview={onPreview}
        authorInitials="М"
        currentUserId={7}
      />,
    );

    expect(container.querySelector(".crm-lead-chatter--new")).toBeInTheDocument();
    const newestNote = screen.getByText(/Договорились перезвонить завтра/);
    const olderHistory = screen.getByText(/Перезвонить/);
    expect(
      newestNote.compareDocumentPosition(olderHistory) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Поиск по ленте" }));
    await user.type(screen.getByPlaceholderText("Искать в ленте…"), "Договорились");
    expect(screen.getByText(/Договорились перезвонить завтра/)).toBeVisible();
    expect(screen.queryByText(/Перезвонить/)).not.toBeInTheDocument();

    await user.click(screen.getByTitle("договор.pdf · 2.0 КБ"));
    expect(onPreview).toHaveBeenCalledWith(file);

    await user.click(screen.getByRole("button", { name: "Изменить примечание" }));
    const edit = screen.getByRole("textbox", { name: "Изменить примечание" });
    await user.clear(edit);
    await user.type(edit, "Обновлённая заметка");
    await user.click(screen.getByRole("button", { name: "Сохранить" }));
    expect(onEditNote).toHaveBeenCalledWith(2, "Обновлённая заметка");

    await user.click(screen.getByRole("button", { name: "Изменить примечание" }));
    const upload = screen.getByLabelText("Файлы примечания");
    const addedFile = new File(["скан"], "скан.pdf", { type: "application/pdf" });
    await user.upload(upload, addedFile);
    expect(onUpload).toHaveBeenCalledWith(addedFile, 2);
    await user.click(screen.getByRole("button", { name: "Отмена" }));

    await user.click(screen.getByRole("button", { name: "Удалить запись" }));
    expect(confirm).toHaveBeenCalledWith("Удалить эту запись из ленты?");
    expect(onDeleteEntry).toHaveBeenCalledWith(note);

    await user.type(
      screen.getByRole("textbox", { name: "Текст внутреннего примечания" }),
      "Новая запись",
    );
    await user.click(screen.getByRole("button", { name: /^Лог$/ }));
    expect(onSubmit).toHaveBeenCalledWith("Новая запись", []);
    confirm.mockRestore();
  });
});
