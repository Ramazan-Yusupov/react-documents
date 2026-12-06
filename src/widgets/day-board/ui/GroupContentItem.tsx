import { useState } from 'react';
import { FaChevronDown, FaChevronUp } from 'react-icons/fa6';
import { useSearchParams } from 'react-router-dom';

import type { PlanGroup, PlanTask } from '@/entities/plan';

import { GroupEditor, TaskEditor } from '@/features/edit-plan-items';
import { Button } from '@/shared/ui';
import { TaskItem } from './TaskItem';
import { ChecklistCount } from './ChecklistCount';
import { isGroupCollapsed, useCollapsedGroups } from '../model/useCollapsedGroups';

const COLLAPSED_MATERIALS_COUNT = 4;

interface GroupContentItemProps {
  day: number;
  group: PlanGroup;
  tasks: PlanTask[];
  highlightTarget?: string;
}

export function GroupContentItem({ day, group, tasks, highlightTarget }: GroupContentItemProps) {
  const [materialsExpanded, setMaterialsExpanded] = useState(false);
  const [searchParams, setSearchParams] = useSearchParams();
  const collapsedGroups = useCollapsedGroups((state) => state.collapsed);
  const toggleCollapsed = useCollapsedGroups((state) => state.toggle);
  const setCollapsed = useCollapsedGroups((state) => state.setCollapsed);
  const hasHiddenMaterials = tasks.length > COLLAPSED_MATERIALS_COUNT;
  const sortedTasks = [...tasks].sort((first, second) => {
    const firstHasFiles = (first.files?.length ?? 0) > 0;
    const secondHasFiles = (second.files?.length ?? 0) > 0;

    return Number(secondHasFiles) - Number(firstHasFiles);
  });
  const highlightedTask = sortedTasks.find((task) => highlightTarget === `task:${task.id}`);
  const storedCollapsed = isGroupCollapsed(collapsedGroups, day, group.id);
  const relevantHighlight = highlightedTask
    ? (highlightTarget ?? '')
    : highlightTarget === `group:${group.id}`
      ? highlightTarget
      : '';
  const forcedOpen = Boolean(relevantHighlight);
  const collapsed = storedCollapsed && !forcedOpen;
  const handleCollapseToggle = () => {
    if (forcedOpen) {
      setCollapsed(day, group.id, true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('highlight');
      setSearchParams(nextParams, { replace: true });
      return;
    }
    toggleCollapsed(day, group.id);
  };
  const collapsedTasks = sortedTasks.slice(0, COLLAPSED_MATERIALS_COUNT);
  const visibleCollapsedTasks =
    highlightedTask && !collapsedTasks.includes(highlightedTask)
      ? [...collapsedTasks.slice(0, COLLAPSED_MATERIALS_COUNT - 1), highlightedTask]
      : collapsedTasks;
  const visibleTasks =
    hasHiddenMaterials && !materialsExpanded ? visibleCollapsedTasks : sortedTasks;

  return (
    <section
      className={`flex flex-col rounded-2xl border-2 border-slate-800 p-3 pl-10 ${collapsed ? 'gap-0' : 'gap-3'}`}
    >
      <div className="flex min-w-0 items-center justify-between gap-2">
        <button
          type="button"
          className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-blue-500/50"
          aria-expanded={!collapsed}
          aria-label={`${collapsed ? 'Развернуть' : 'Свернуть'} карточку ${group.title}`}
          onClick={handleCollapseToggle}
        >
          {collapsed ? (
            <FaChevronDown className="shrink-0 text-slate-500" size={12} />
          ) : (
            <FaChevronUp className="shrink-0 text-slate-500" size={12} />
          )}
          <h3 className="min-w-0 truncate font-medium text-slate-200" title={group.title}>
            {group.title}
          </h3>
          {collapsed && (
            <span className="shrink-0 text-xs text-slate-500">
              {tasks.length} {materialLabel(tasks.length)}
            </span>
          )}
        </button>

        <div className="flex shrink-0 items-center gap-1">
          {group.checklist && <ChecklistCount tasks={tasks} />}
          <GroupEditor day={day} group={group} />
        </div>
      </div>

      {!collapsed &&
        visibleTasks.map((task) => (
          <TaskItem
            key={task.id}
            task={task}
            day={day}
            highlighted={highlightTarget === `task:${task.id}`}
          />
        ))}

      {!collapsed && hasHiddenMaterials && (
        <Button
          size="sm"
          variant="ghost"
          icon={materialsExpanded ? <FaChevronUp /> : <FaChevronDown />}
          onClick={() => setMaterialsExpanded((expanded) => !expanded)}
        >
          {materialsExpanded
            ? 'Скрыть материалы'
            : `Показать ещё ${tasks.length - COLLAPSED_MATERIALS_COUNT}`}
        </Button>
      )}

      {!collapsed && <TaskEditor day={day} groupId={group.id} />}
    </section>
  );
}

function materialLabel(count: number) {
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return 'материалов';
  const mod10 = count % 10;
  if (mod10 === 1) return 'материал';
  if (mod10 >= 2 && mod10 <= 4) return 'материала';
  return 'материалов';
}
