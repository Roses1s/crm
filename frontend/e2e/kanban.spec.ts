import { expect, test, type Locator, type Page } from "@playwright/test";

const UI_VIEW_STORAGE_KEY = "crm.ui.1.v1";
const EMAIL = "playwright@crmdetroid.ru";
const PASSWORD = "BrowserTest123!";
const REFERENCE_WIDTHS = [1568, 1280, 1240, 900, 680, 390] as const;
const REFERENCE_HEIGHTS = [720, 680] as const;
const PRIORITY_LEAD = "Тестовый клиент 161";

async function openNewBoard(page: Page) {
  await page.goto("/login");
  await page.evaluate(({ key, value }) => window.localStorage.setItem(key, value), {
    key: UI_VIEW_STORAGE_KEY,
    value: "new",
  });
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Войти" }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await page.goto("/crm");
  await expect(page.locator(".crm-kanban-renderer")).toBeVisible();
  await expect(page.getByTestId("kanban-column-1")).toBeVisible();
}

async function widthOf(locator: Locator): Promise<number> {
  const box = await locator.boundingBox();
  expect(box).not.toBeNull();
  return box!.width;
}

async function expectStageNames(page: Page, names: string[]) {
  await expect(page.locator(".crm-kanban-column--new .crm-kanban-stage-title__text")).toHaveText(
    names,
  );
}

async function stageTitle(page: Page, name: string): Promise<Locator> {
  const testId = await page.locator(".crm-kanban-column--new").evaluateAll((columns, stageName) => {
    const column = columns.find(
      (entry) =>
        entry.querySelector(".crm-kanban-stage-title__text")?.textContent?.trim() === stageName,
    );
    return column?.getAttribute("data-testid") ?? null;
  }, name);
  if (!testId) throw new Error(`Этап «${name}» не найден на доске`);
  return page.getByTestId(testId).getByRole("button", { name, exact: true });
}

async function stageIdsInDomOrder(page: Page): Promise<number[]> {
  return page
    .locator(".crm-kanban-column--new")
    .evaluateAll((columns) =>
      columns.map((column) =>
        Number(column.getAttribute("data-testid")?.replace("kanban-column-", "")),
      ),
    );
}

async function expectReorderRequest(
  page: Page,
  expectedStageIds: number[],
  action: () => Promise<void>,
) {
  const responsePromise = page.waitForResponse((response) => {
    const url = new URL(response.url());
    return url.pathname === "/api/v1/crm/stages/reorder" && response.request().method() === "POST";
  });
  await action();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  expect(JSON.parse(response.request().postData() ?? "{}").stage_ids).toEqual(expectedStageIds);
  expect((await response.json()).map((stage: { id: number }) => stage.id)).toEqual(
    expectedStageIds,
  );
}

async function dragStageWithMouse(page: Page, sourceName: string, targetName: string) {
  const source = await stageTitle(page, sourceName);
  const target = await stageTitle(page, targetName);
  await source.scrollIntoViewIfNeeded();
  await target.scrollIntoViewIfNeeded();
  const sourceBox = await source.boundingBox();
  const targetBox = await target.boundingBox();
  expect(sourceBox).not.toBeNull();
  expect(targetBox).not.toBeNull();

  await page.mouse.move(sourceBox!.x + sourceBox!.width / 2, sourceBox!.y + sourceBox!.height / 2);
  await page.mouse.down();
  await page.mouse.move(targetBox!.x + targetBox!.width / 2, targetBox!.y + targetBox!.height / 2, {
    steps: 12,
  });
  await page.mouse.up();
}

async function dragStageWithKeyboard(
  page: Page,
  stageName: string,
  targetName: string,
  arrowKey: "ArrowLeft" | "ArrowRight",
) {
  const stage = await stageTitle(page, stageName);
  await stage.focus();
  await expect(stage).toBeFocused();
  const announcements = page.locator('[aria-live="assertive"]');
  await page.keyboard.press("Space");
  await expect(announcements).toContainText(
    new RegExp(`(?:Поднят|Перемещается) этап «${stageName}»`),
  );
  await page.keyboard.press(arrowKey);
  await expect(announcements).toContainText(
    `Перемещается этап «${stageName}» к этап «${targetName}».`,
  );
  await page.keyboard.press("Space");
}

async function savePriority(page: Page, card: Locator, priority: number) {
  const responsePromise = page.waitForResponse((response) => {
    const request = response.request();
    const url = new URL(response.url());
    if (request.method() !== "PATCH" || !/^\/api\/v1\/crm\/leads\/\d+$/.test(url.pathname)) {
      return false;
    }
    return Number(JSON.parse(request.postData() ?? "{}").priority) === priority;
  });
  await card.getByRole("button", { name: "Приоритет 3" }).click();
  const response = await responsePromise;
  expect(response.ok()).toBe(true);
  expect(JSON.parse(response.request().postData() ?? "{}").priority).toBe(priority);
  expect((await response.json()).priority).toBe(priority);
}

test("новая доска сохраняет фактическую геометрию на контрольных размерах окна", async ({
  page,
}) => {
  await openNewBoard(page);
  const board = page.locator(".crm-kanban-renderer");
  const firstColumn = page.getByTestId("kanban-column-1");
  const secondColumn = page.getByTestId("kanban-column-2");
  const stageCreator = board.locator(".crm-kanban-stage-creator");
  const firstCard = firstColumn.locator(".crm-lead-card__drag--new").first();
  let expectedCardWidth: number | undefined;
  let expectedCardHeight: number | undefined;

  await expect(firstCard).toBeVisible();
  for (const width of REFERENCE_WIDTHS) {
    for (const height of REFERENCE_HEIGHTS) {
      await page.setViewportSize({ width, height });
      await expect(board).toHaveCSS("column-gap", "10px");
      expect(await widthOf(firstColumn)).toBe(258);
      expect(await widthOf(secondColumn)).toBe(258);
      expect(await widthOf(stageCreator)).toBe(258);

      const cardGeometry = await firstCard.evaluate((card) => {
        const style = getComputedStyle(card);
        const cards = card.parentElement!;
        return {
          cardWidth: card.getBoundingClientRect().width,
          cardHeight: card.getBoundingClientRect().height,
          cardsWidth: cards.clientWidth,
          marginLeft: Number.parseFloat(style.marginLeft),
          marginRight: Number.parseFloat(style.marginRight),
          innerCardWidth: card.querySelector(".crm-lead-card--new")!.getBoundingClientRect().width,
        };
      });
      expect(cardGeometry.marginLeft).toBe(10);
      expect(cardGeometry.marginRight).toBe(10);
      expect(
        cardGeometry.cardWidth + cardGeometry.marginLeft + cardGeometry.marginRight,
      ).toBeCloseTo(cardGeometry.cardsWidth, 1);
      expect(cardGeometry.innerCardWidth).toBeCloseTo(cardGeometry.cardWidth, 1);
      if (expectedCardWidth === undefined) expectedCardWidth = cardGeometry.cardWidth;
      if (expectedCardHeight === undefined) expectedCardHeight = cardGeometry.cardHeight;
      expect(cardGeometry.cardWidth).toBeCloseTo(expectedCardWidth, 1);
      expect(cardGeometry.cardHeight).toBeCloseTo(expectedCardHeight, 1);

      await firstCard.scrollIntoViewIfNeeded();
      const sourceBox = await firstCard.boundingBox();
      expect(sourceBox).not.toBeNull();
      const overlayCard = page.locator(".crm-lead-card--overlay");
      await page.mouse.move(sourceBox!.x + 24, sourceBox!.y + 20);
      await page.mouse.down();
      try {
        await page.mouse.move(sourceBox!.x + 36, sourceBox!.y + 20, { steps: 4 });
        await expect(overlayCard).toBeVisible();
        const overlayGeometry = await overlayCard.evaluate((card) => {
          const style = getComputedStyle(card);
          return {
            width: Number.parseFloat(style.width),
            height: Number.parseFloat(style.height),
          };
        });
        expect(overlayGeometry.width).toBeCloseTo(cardGeometry.cardWidth, 1);
        expect(overlayGeometry.height).toBeCloseTo(cardGeometry.cardHeight, 1);
      } finally {
        await page.mouse.up();
      }
      await expect(overlayCard).toHaveCount(0);

      await firstColumn.getByRole("button", { name: "Свернуть этап" }).click();
      const foldedColumn = page.getByTestId("kanban-column-1");
      await expect(foldedColumn).toHaveClass(/crm-kanban-column--new-folded/);
      const foldedGeometry = await foldedColumn.evaluate((column) => {
        const name = column.querySelector(".crm-kanban-column__folded-name");
        return {
          width: column.getBoundingClientRect().width,
          flexDirection: getComputedStyle(column).flexDirection,
          writingMode: getComputedStyle(name!).writingMode,
        };
      });
      expect(foldedGeometry.width).toBe(width > 680 ? 44 : 258);
      if (width > 680) {
        expect(foldedGeometry.flexDirection).toBe("column");
        expect(foldedGeometry.writingMode).toBe("vertical-rl");
      } else {
        expect(foldedGeometry.flexDirection).toBe("row");
        expect(foldedGeometry.writingMode).toBe("horizontal-tb");
      }
      await foldedColumn.click();
      await expect(page.getByTestId("kanban-column-1")).not.toHaveClass(
        /crm-kanban-column--new-folded/,
      );
    }
  }
});

test("звёзды на полной карточке сохраняют и повторно сбрасывают приоритет без drag или перехода", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openNewBoard(page);
  const card = page
    .getByTestId("kanban-column-2")
    .locator(`[aria-label="Переместить ${PRIORITY_LEAD}"]`);
  const rating = card.locator(".crm-star-rating--new");
  await expect(card.getByRole("heading", { name: PRIORITY_LEAD })).toBeVisible();
  await expect(rating).toHaveAttribute("aria-label", "Приоритет: 1 из 3");

  await expect(page.locator(".crm-lead-card--overlay")).toHaveCount(0);
  await savePriority(page, card, 3);
  await expect(rating).toHaveAttribute("aria-label", "Приоритет: 3 из 3");
  for (const priority of [1, 2, 3]) {
    await expect(card.getByRole("button", { name: `Приоритет ${priority}` })).toHaveAttribute(
      "data-selected",
      "true",
    );
  }
  await expect(page.locator(".crm-lead-card--overlay")).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm$/);

  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  const reloadedCard = page
    .getByTestId("kanban-column-2")
    .locator(`[aria-label="Переместить ${PRIORITY_LEAD}"]`);
  const reloadedRating = reloadedCard.locator(".crm-star-rating--new");
  await expect(reloadedRating).toHaveAttribute("aria-label", "Приоритет: 3 из 3");
  await savePriority(page, reloadedCard, 0);
  await expect(reloadedRating).toHaveAttribute("aria-label", "Приоритет: 0 из 3");
  for (const priority of [1, 2, 3]) {
    await expect(
      reloadedCard.getByRole("button", { name: `Приоритет ${priority}` }),
    ).toHaveAttribute("data-selected", "false");
  }
  await expect(page.locator(".crm-lead-card--overlay")).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm$/);

  await page.reload();
  await expect(
    page
      .getByTestId("kanban-column-2")
      .locator(`[aria-label="Переместить ${PRIORITY_LEAD}"] .crm-star-rating--new`),
  ).toHaveAttribute("aria-label", "Приоритет: 0 из 3");
});

test("колонки новой доски сохраняют перенос мышью и полный порядок на сервере", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openNewBoard(page);
  await expectStageNames(page, ["Новый", "Переговоры"]);
  const [firstStageId, secondStageId] = await stageIdsInDomOrder(page);

  await expectReorderRequest(page, [secondStageId, firstStageId], () =>
    dragStageWithMouse(page, "Новый", "Переговоры"),
  );
  await expectStageNames(page, ["Переговоры", "Новый"]);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expectStageNames(page, ["Переговоры", "Новый"]);

  await expectReorderRequest(page, [firstStageId, secondStageId], () =>
    dragStageWithMouse(page, "Новый", "Переговоры"),
  );
  await expectStageNames(page, ["Новый", "Переговоры"]);
  await page.reload();
  await expectStageNames(page, ["Новый", "Переговоры"]);
});

test("колонки новой доски сохраняют перенос клавиатурой и полный порядок на сервере", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await openNewBoard(page);
  await expectStageNames(page, ["Новый", "Переговоры"]);
  const [firstStageId, secondStageId] = await stageIdsInDomOrder(page);

  await expectReorderRequest(page, [secondStageId, firstStageId], () =>
    dragStageWithKeyboard(page, "Новый", "Переговоры", "ArrowRight"),
  );
  await expectStageNames(page, ["Переговоры", "Новый"]);
  await page.reload();
  await expect(page.locator("html")).toHaveAttribute("data-ui", "new");
  await expectStageNames(page, ["Переговоры", "Новый"]);

  await expectReorderRequest(page, [firstStageId, secondStageId], () =>
    dragStageWithKeyboard(page, "Новый", "Переговоры", "ArrowLeft"),
  );
  await expectStageNames(page, ["Новый", "Переговоры"]);
  await page.reload();
  await expectStageNames(page, ["Новый", "Переговоры"]);
});
