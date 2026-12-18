import { createPortal } from 'react-dom';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import { DndContext, DragOverlay, closestCenter } from '@dnd-kit/core';
import { SortableContext, verticalListSortingStrategy } from '@dnd-kit/sortable';

import type { EditScope, PlanDay, PlanWidgetType } from '@/entities/plan';

import { Button, Card } from '@/shared/ui';
import { FaChevronDown, FaChevronUp } from 'react-icons/fa6';

import { AddContentMenu } from './AddContentMenu';
import { DragPreview } from './DragPreview';
import { DragPreviewContent } from './DragPreviewContent';
import { GroupContentItem } from './GroupContentItem';
import { MaterialSearch } from './MaterialSearch';
import { PlanWidgetItem } from './PlanWidgetItem';
import { SortableContentItem } from './SortableContentItem';
import { StandaloneTaskItem } from './StandaloneTaskItem';

import { getContentSortableId, getDayContentOrder } from '../model/getDayContentOrder';
import { getGroupTasks } from '../model/getGroupTasks';
import { useDayBoardDnd } from '../model/useDayBoardDnd';
import { isGroupCollapsed, useCollapsedGroups } from '../model/useCollapsedGroups';

interface DayBoardViewProps {
  day: number;
  planDay: PlanDay;
  onAddWidget: (type: PlanWidgetType, scope: EditScope) => string | null;
  experimentalTree?: boolean;
}

export function DayBoardView({
  day,
  planDay,
  onAddWidget,
  experimentalTree = false,
}: DayBoardViewProps) {
  const [searchActive, setSearchActive] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchParams] = useSearchParams();
  const contentRef = useRef<HTMLDivElement>(null);
  const highlightTarget = searchParams.get('highlight') ?? '';
  const contentOrder = getDayContentOrder(planDay);
  const isEmptyDay =
    planDay.groups.length === 0 && planDay.tasks.length === 0 && planDay.widgets.length === 0;
  const collapsedGroups = useCollapsedGroups((state) => state.collapsed);
  const setCollapsedForDay = useCollapsedGroups((state) => state.setForDay);
  const collapsibleIds = [
    ...planDay.groups.map((group) => group.id),
    ...planDay.widgets.map((widget) => widget.id),
  ];
  const allItemsCollapsed =
    collapsibleIds.length > 0 &&
    collapsibleIds.every((id) => isGroupCollapsed(collapsedGroups, day, id));

  useEffect(() => {
    if (!highlightTarget || searchActive) return;

    const frame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        contentRef.current
          ?.querySelector<HTMLElement>('[data-search-highlight="true"]')
          ?.scrollIntoView({ behavior: 'smooth', block: 'center', inline: 'nearest' });
      });
    });

    return () => cancelAnimationFrame(frame);
  }, [day, highlightTarget, searchActive]);

  const {
    activeDragItem,
    activeDragSize,
    sensors,
    handleDragStart,
    handleDragEnd,
    resetDragState,
  } = useDayBoardDnd({
    day,
    planDay,
    contentOrder,
  });

  return (
    <Card
      classNameMain="h-auto min-h-0 xl:h-full"
      className="h-auto min-h-0 overflow-visible xl:h-full xl:overflow-hidden"
      classNameChild="min-h-0 flex-none overflow-visible xl:flex-1 xl:overflow-hidden"
    >
      <MaterialSearch
        active={searchActive}
        query={searchQuery}
        onActivate={() => setSearchActive(true)}
        onQueryChange={setSearchQuery}
        onClose={() => {
          setSearchActive(false);
          setSearchQuery('');
        }}
      />

      {!searchActive && <AddContentMenu day={day} planDay={planDay} onAddWidget={onAddWidget} />}

      {!searchActive && collapsibleIds.length > 1 && (
        <div className="flex justify-end">
          <Button
            size="sm"
            variant="ghost"
            icon={allItemsCollapsed ? <FaChevronDown /> : <FaChevronUp />}
            onClick={() => setCollapsedForDay(day, collapsibleIds, !allItemsCollapsed)}
          >
            {allItemsCollapsed ? 'Развернуть все' : 'Свернуть все'}
          </Button>
        </div>
      )}

      {!searchActive && (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          onDragStart={handleDragStart}
          onDragEnd={handleDragEnd}
          onDragCancel={resetDragState}
        >
          <div
            ref={contentRef}
            className="min-h-0 flex-none overflow-visible space-y-4 pr-1 scrollbar-none xl:flex-1 xl:overflow-y-auto xl:overscroll-contain"
          >
            {isEmptyDay && (
              <div
                role="status"
                className="flex min-h-48 flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-800 px-6 text-center"
              >
                <p className="font-medium text-slate-300">Пусто</p>
                <p className="text-sm text-slate-500">
                  В этом дне пока нет карточек, материалов и виджетов.
                </p>
              </div>
            )}

            <SortableContext
              items={contentOrder.map(getContentSortableId)}
              strategy={verticalListSortingStrategy}
            >
              {contentOrder.map((item) => {
                if (item.type === 'group') {
                  const group = planDay.groups.find((current) => current.id === item.id);

                  if (!group) return null;

                  const tasks = getGroupTasks(planDay.tasks, group.id);

                  return (
                    <SortableContentItem
                      key={`group-${group.id}`}
                      item={item}
                      highlighted={highlightTarget === `group:${group.id}`}
                    >
                      <GroupContentItem
                        day={day}
                        group={group}
                        tasks={tasks}
                        highlightTarget={highlightTarget}
                        experimentalTree={experimentalTree}
                      />
                    </SortableContentItem>
                  );
                }

                if (item.type === 'task') {
                  const task = planDay.tasks.find(
                    (current) => current.id === item.id && current.groupId === null,
                  );

                  if (!task) return null;

                  return (
                    <SortableContentItem
                      key={`task-${task.id}`}
                      item={item}
                      highlighted={highlightTarget === `task:${task.id}`}
                    >
                      <StandaloneTaskItem task={task} day={day} />
                    </SortableContentItem>
                  );
                }

                const widget = planDay.widgets.find((current) => current.id === item.id);

                if (!widget) return null;

                return (
                  <SortableContentItem
                    key={`widget-${widget.id}`}
                    item={item}
                    highlighted={highlightTarget === `widget:${widget.id}`}
                  >
                    <PlanWidgetItem
                      day={day}
                      widget={widget}
                      highlighted={highlightTarget === `widget:${widget.id}`}
                    />
                  </SortableContentItem>
                );
              })}
            </SortableContext>
          </div>

          {createPortal(
            <DragOverlay adjustScale={false} dropAnimation={null}>
              {activeDragItem && activeDragSize ? (
                <DragPreview size={activeDragSize}>
                  <DragPreviewContent item={activeDragItem} day={day} planDay={planDay} />
                </DragPreview>
              ) : null}
            </DragOverlay>,
            document.body,
          )}
        </DndContext>
      )}
    </Card>
  );
}
