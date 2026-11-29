import {
  DndContext,
  MeasuringStrategy,
  pointerWithin,
  DragOverlay,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCorners,
  defaultDropAnimationSideEffects,
  useSensor,
  useSensors,
  type Announcements,
  type DragEndEvent,
  type DragStartEvent,
  type DropAnimation,
  type ScreenReaderInstructions,
  type UniqueIdentifier,
} from "@dnd-kit/core";
import {
  horizontalListSortingStrategy,
  SortableContext,
  sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { Plus } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";

import { AppShell, ControlPanel } from "@/app/layout/AppShell";
import { ApiError } from "@/shared/api/client";
import { BoardBanner } from "@/features/crm/board/BoardBanner";
import { BoardSuggestions } from "@/features/crm/board/BoardSuggestions";
import { StageColumn } from "@/features/crm/board/StageColumn";
import { LeadCard } from "@/features/crm/board/LeadCard";
import { useFoldedStages } from "@/features/crm/board/folded-stages";
import { isStageDragId, reorderedStageIds, stageDragId } from "@/features/crm/board/stage-order";
import { LeadListView } from "@/features/crm/list/LeadListView";
import { QuickCreateLeadDialog } from "@/features/crm/lead-form/QuickCreateLeadDialog";
import { useUiView } from "@/shared/lib/ui-view";
import "./crm-new-view.css";
import {
  LEAD_PAGE_SIZE,
  useCreateStage,
  useInfiniteLeads,
  useMe,
  useMoveLead,
  useReorderStages,
  useStages,
} from "@/shared/api/hooks";
import type { Lead } from "@/shared/types";

// Приземление карточки: чуть дольше обычного и с «доводкой» в конце —
// так глаз успевает проследить путь от курсора до места в колонке.
const dropAnimation: DropAnimation = {
  duration: 260,
  easing: "cubic-bezier(0.2, 0, 0, 1)",
  sideEffects: defaultDropAnimationSideEffects({
    styles: { active: { opacity: "0.4" } },
  }),
};

/**
 * Канбан лидов.
 *
 * Панели фильтров нет: доска у каждого своя, нужную карточку ищут поиском.
 * В адресной строке живут поисковый запрос, режим просмотра и номер чужой
 * доски (`board`) — такую ссылку можно переслать коллеге. Перетаскивание
 * карточки меняет этап на сервере, после ответа колонки перечитывают свои
 * страницы.
 */
export function KanbanPage() {
  const [params, setParams] = useSearchParams();

  const search = params.get("search") ?? "";
  // Администратор может открыть доску сотрудника: номер лежит в адресе
  // (?board=N).
  const boardParam = params.get("board");
  const view = params.get("view") === "list" ? "list" : "kanban";

  const [searchInput, setSearchInput] = useState(search);
  const { data: me } = useMe();
  const [uiView] = useUiView(me?.id);
  const isNewView = uiView === "new";
  const isAdmin = me?.role === "admin";
  const boardUserId = isAdmin && boardParam ? Number(boardParam) : null;
  const boardOwnerId = boardUserId ?? me?.id ?? null;
  const [folded, setFolded] = useFoldedStages(me?.id ?? null, boardOwnerId);
  const [activeLead, setActiveLead] = useState<Lead | null>(null);
  const [newStage, setNewStage] = useState(false);
  // Кнопка «Новый»: вместо перехода на полную карточку — простая форма
  // с четырьмя обязательными полями (QuickCreateLeadDialog).
  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [stageName, setStageName] = useState("");
  const boardFilterKey = JSON.stringify([search, boardUserId]);
  const [loadedStageLeads, setLoadedStageLeads] = useState<{
    filterKey: string;
    byStage: Map<number, Lead[]>;
  }>({ filterKey: "", byStage: new Map() });
  const onStageLeadsChange = useCallback(
    (stageId: number, stageLeads: Lead[]) => {
      setLoadedStageLeads((previous) => {
        const byStage =
          previous.filterKey === boardFilterKey ? previous.byStage : new Map<number, Lead[]>();
        if (previous.filterKey === boardFilterKey && byStage.get(stageId) === stageLeads) {
          return previous;
        }
        const next = new Map(byStage);
        next.set(stageId, stageLeads);
        return { filterKey: boardFilterKey, byStage: next };
      });
    },
    [boardFilterKey],
  );

  // Поиск уходит на сервер с задержкой: иначе запрос улетал бы на каждую
  // букву.
  useEffect(() => {
    const timer = setTimeout(() => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (searchInput) next.set("search", searchInput);
          else next.delete("search");
          return next;
        },
        { replace: true },
      );
    }, 300);
    return () => clearTimeout(timer);
  }, [searchInput, setParams]);

  // Фильтров в интерфейсе нет: доска у каждого своя, нужную карточку ищут
  // поиском. Из параметров адреса остаётся чужая доска для администратора.
  const { data: stages = [] } = useStages(boardUserId);
  const listQuery = useInfiniteLeads(
    { search, assigned: boardUserId },
    LEAD_PAGE_SIZE,
    view === "list",
  );
  const leadsByStage =
    loadedStageLeads.filterKey === boardFilterKey
      ? loadedStageLeads.byStage
      : new Map<number, Lead[]>();
  const boardLeads = stages.flatMap((stage) => leadsByStage.get(stage.id) ?? []);
  const listLeads = listQuery.data?.items ?? [];
  const leads = view === "list" ? listLeads : boardLeads;
  const moveLead = useMoveLead();
  const reorderStages = useReorderStages();
  const createStage = useCreateStage();

  function setFilter(key: string, value: string) {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next);
  }

  /**
   * Сначала определяем элемент прямо под курсором и только при промахе
   * ищем ближайший. Один closestCorners промахивался: угол соседней
   * колонки мог оказаться ближе, чем колонка, в которую целится человек.
   */
  function collisionDetection(args: Parameters<typeof closestCorners>[0]) {
    const stageIsDragged = isStageDragId(args.active.id);
    const relevant = (collisions: ReturnType<typeof pointerWithin>) =>
      collisions.filter((collision) =>
        stageIsDragged ? isStageDragId(collision.id) : !isStageDragId(collision.id),
      );
    const pointer = relevant(pointerWithin(args));
    return pointer.length > 0 ? pointer : relevant(closestCorners(args));
  }

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 150, tolerance: 5 },
    }),
    // Клавиатурный сенсор: доской можно управлять без мыши. Пробел/Enter
    // поднимает карточку или этап, стрелки выбирают место, повторный
    // Пробел/Enter отпускает, Escape отменяет.
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  );

  // Описание перетаскиваемого элемента для голосовых объявлений
  // скринридера.
  function describeDragItem(id: UniqueIdentifier): string {
    if (isStageDragId(id)) {
      const stageId = Number(String(id).replace("stage-", ""));
      const stage = stages.find((s) => s.id === stageId);
      return stage ? `этап «${stage.name}»` : "этап";
    }
    const leadId = Number(String(id).replace("lead-", ""));
    const lead = leads.find((l) => l.id === leadId);
    return lead ? `лид «${lead.name}»` : "лид";
  }

  // Русские объявления скринридеру о том, что происходит при
  // перетаскивании.
  const announcements: Announcements = {
    onDragStart: ({ active }) =>
      `Поднят ${describeDragItem(active.id)}. Стрелками выберите новое место.`,
    onDragOver: ({ active, over }) =>
      over
        ? `Перемещается ${describeDragItem(active.id)} к ${describeDragItem(over.id)}.`
        : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Готово: ${describeDragItem(active.id)} перемещён к ${describeDragItem(over.id)}.`
        : `Перемещение отменено: ${describeDragItem(active.id)} остался на месте.`,
    onDragCancel: ({ active }) =>
      `Перемещение отменено: ${describeDragItem(active.id)} остался на месте.`,
  };

  const screenReaderInstructions: ScreenReaderInstructions = {
    draggable:
      "Чтобы поднять элемент, нажмите пробел или Enter. Двигайте стрелками. " +
      "Пробел или Enter — отпустить в выбранном месте, Escape — отменить.",
  };

  function onDragStart(event: DragStartEvent) {
    if (isStageDragId(event.active.id)) {
      setActiveLead(null);
      return;
    }
    const id = Number(String(event.active.id).replace("lead-", ""));
    setActiveLead(leads.find((l) => l.id === id) ?? null);
  }

  function onDragEnd(event: DragEndEvent) {
    setActiveLead(null);
    const { active, over } = event;
    const nextStageOrder = reorderedStageIds(stages, active.id, over?.id ?? null);
    if (nextStageOrder) {
      reorderStages.mutate(nextStageOrder);
      return;
    }
    if (isStageDragId(active.id) || !over) return;

    const leadId = Number(String(active.id).replace("lead-", ""));
    let stageId: number | null = null;
    if (String(over.id).startsWith("stage-")) {
      stageId = Number(String(over.id).replace("stage-", ""));
    } else if (String(over.id).startsWith("lead-")) {
      const target = leads.find((l) => l.id === Number(String(over.id).replace("lead-", "")));
      stageId = target?.stage_id ?? null;
    }

    const lead = leads.find((l) => l.id === leadId);
    if (lead && stageId && lead.stage_id !== stageId) {
      moveLead.mutate({
        id: leadId,
        stage_id: stageId,
        expected_updated_at: lead.updated_at,
      });
    }
  }

  return (
    <AppShell>
      <ControlPanel
        title="Лиды"
        search={searchInput}
        onSearch={setSearchInput}
        onNew={() => setQuickCreateOpen(true)}
        view={view}
        onView={(v) => setFilter("view", v === "list" ? "list" : "")}
        count={view === "list" ? listQuery.data?.total : undefined}
        loadedCount={view === "list" ? listLeads.length : undefined}
        searchSuggestions={
          isAdmin ? (
            <BoardSuggestions
              query={searchInput}
              excludeUserId={boardUserId}
              newView={isNewView}
              onPick={(userId) => {
                // Строку поиска очищаем: на чужой доске отбор по фамилии
                // сотрудника больше не нужен.
                setSearchInput("");
                setFilter("board", String(userId));
              }}
            />
          ) : undefined
        }
      ></ControlPanel>

      {boardUserId !== null && (
        <BoardBanner
          boardUserId={boardUserId}
          onLeave={() => setFilter("board", "")}
          newView={isNewView}
        />
      )}

      {(moveLead.isError || reorderStages.isError) && (
        <div
          role="alert"
          className={`crm-kanban-page-alert mx-4 mt-3 rounded-[4px] border border-odoo-danger/30 bg-odoo-danger/10 px-3 py-2 text-sm text-odoo-danger${isNewView ? " crm-kanban-page-alert--new" : ""}`}
        >
          {reorderStages.isError
            ? "Не удалось изменить порядок этапов. Изменение отменено."
            : moveLead.error instanceof ApiError && moveLead.error.code === "lead_conflict"
              ? "Карточка уже изменена другим пользователем. Доска обновлена — попробуйте снова."
              : "Не удалось переместить лид. Изменение отменено."}
        </div>
      )}

      {view === "list" && (
        <LeadListView
          leads={listLeads}
          stages={stages}
          newView={isNewView}
          groupBy="stage"
          total={listQuery.data?.total}
          hasNextPage={listQuery.hasNextPage}
          isFetchingNextPage={listQuery.isFetchingNextPage}
          onLoadMore={() => void listQuery.fetchNextPage()}
        />
      )}

      {view !== "list" && (
        <div className="crm-kanban-renderer flex h-[calc(100dvh-var(--odoo-record-control-panel-height))] min-h-0 snap-x snap-mandatory gap-0 overflow-x-auto overflow-y-hidden overscroll-x-contain bg-odoo-board-canvas pl-2 md:snap-none">
          <DndContext
            sensors={sensors}
            accessibility={{ announcements, screenReaderInstructions }}
            collisionDetection={collisionDetection}
            // Колонки переизмеряются постоянно: при прокрутке доски старые
            // координаты давали «залипание» подсветки и промахи курсора.
            measuring={{ droppable: { strategy: MeasuringStrategy.Always } }}
            onDragStart={onDragStart}
            onDragCancel={() => setActiveLead(null)}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={stages.map((stage) => stageDragId(stage.id))}
              strategy={horizontalListSortingStrategy}
            >
              {stages.map((stage) => (
                <StageColumn
                  key={stage.id}
                  stage={stage}
                  search={search}
                  assigned={boardUserId}
                  folded={folded.includes(stage.id)}
                  newView={isNewView}
                  onFold={() =>
                    setFolded((f) =>
                      f.includes(stage.id) ? f.filter((x) => x !== stage.id) : [...f, stage.id],
                    )
                  }
                  allStages={stages}
                  onLeadsChange={onStageLeadsChange}
                />
              ))}
            </SortableContext>
            <DragOverlay dropAnimation={dropAnimation} zIndex={50}>
              {activeLead ? <LeadCard lead={activeLead} isOverlay newView={isNewView} /> : null}
            </DragOverlay>
          </DndContext>

          {
            <div
              className={`crm-kanban-stage-creator shrink-0 p-2${
                isNewView ? "" : " w-[var(--odoo-kanban-group-width)]"
              }`}
            >
              {newStage ? (
                <input
                  autoFocus
                  className="crm-kanban-stage-creator__input w-full rounded-[4px] border border-odoo-border px-2 py-1.5 text-sm"
                  placeholder="Название этапа"
                  value={stageName}
                  onChange={(e) => setStageName(e.target.value)}
                  onBlur={() => {
                    if (stageName.trim())
                      createStage.mutate({
                        name: stageName.trim(),
                        ownerId: boardUserId,
                      });
                    setNewStage(false);
                    setStageName("");
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                    if (e.key === "Escape") {
                      setStageName("");
                      setNewStage(false);
                    }
                  }}
                />
              ) : (
                <button
                  type="button"
                  className="crm-kanban-stage-creator__button flex items-center gap-1 text-sm text-odoo-text-muted hover:text-odoo-text"
                  onClick={() => setNewStage(true)}
                >
                  <Plus className="h-4 w-4" /> Добавить этап
                </button>
              )}
            </div>
          }
        </div>
      )}

      {quickCreateOpen && (
        <QuickCreateLeadDialog onClose={() => setQuickCreateOpen(false)} newView={isNewView} />
      )}
    </AppShell>
  );
}
