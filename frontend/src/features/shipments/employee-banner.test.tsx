import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";

import { EmployeeBanner } from "@/features/shipments/employee-banner";
import { renderWithProviders } from "@/test/utils";

vi.mock("@/shared/api/hooks", () => ({
  useUsers: () => ({
    data: [
      {
        id: 2,
        email: "kuznetsov@crmdetroid.ru",
        first_name: "Денис",
        last_name: "Кузнецов",
        role: "manager",
        is_active: true,
      },
    ],
  }),
}));

describe("Плашка отбора заявок сотрудника", () => {
  it("в старом виде сохраняет текст и сброс отбора без нового аватара", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    const { container } = renderWithProviders(<EmployeeBanner userId={2} onLeave={onLeave} />);

    expect(screen.getByRole("status")).toHaveTextContent("Заявки сотрудника: Кузнецов Денис");
    expect(container.querySelector(".nv-avatar")).not.toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /показать все/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("новый вид использует общий квадратный аватар и сохраняет сброс", async () => {
    const user = userEvent.setup();
    const onLeave = vi.fn();
    const { container } = renderWithProviders(
      <EmployeeBanner userId={2} onLeave={onLeave} newView />,
    );

    expect(screen.getByRole("status")).toHaveTextContent("Заявки сотрудника: Кузнецов Денис");
    expect(container.querySelector(".nv-avatar")).toHaveClass("nv-avatar--context");
    expect(container.querySelector(".nv-avatar")).toHaveTextContent("ДК");
    await user.click(screen.getByRole("button", { name: /показать все/i }));
    expect(onLeave).toHaveBeenCalledOnce();
  });

  it("не показывает плашку, если выбранный пользователь отсутствует в ответе API", () => {
    const { container } = renderWithProviders(
      <EmployeeBanner userId={99} onLeave={vi.fn()} newView />,
    );

    expect(container).toBeEmptyDOMElement();
  });
});
