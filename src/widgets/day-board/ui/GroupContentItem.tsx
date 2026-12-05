import { useState } from 'react';
import { FaChevronDown, FaChevronUp } from 'react-icons/fa6';

import type { PlanGroup, PlanTask } from '@/entities/plan';

import { GroupEditor, TaskEditor } from '@/features/edit-plan-items';
import { Button } from '@/shared/ui';
import { TaskItem } from './TaskItem';
import { ChecklistCount } from './ChecklistCount';

const COLLAPSED_MATERIALS_COUNT = 4;

interface GroupContentItemProps {
  day: number;
  group: PlanGroup;
  tasks: PlanTask[];
  highlightTarget?: string;
}

export function GroupContentItem({ day, group, tasks, highlightTarget }: GroupContentItemProps) {
  const [materialsExpanded, setMaterialsExpanded] = useState(false);
  const hasHiddenMaterials = tasks.length > COLLAPSED_MATERIALS_COUNT;
  const sortedTasks = [...tasks].sort((first, second) => {
    const firstHasFiles = (first.files?.length ?? 0) > 0;
    const secondHasFiles = (second.files?.length ?? 0) > 0;

    return Number(secondHasFiles) - Number(firstHasFiles);
  });
  const highlightedTask = sortedTasks.find((task) => highlightTarget === `task:${task.id}`);
  const collapsedTasks = sortedTasks.slice(0, COLLAPSED_MATERIALS_COUNT);
  const visibleCollapsedTasks = highlightedTask && !collapsedTasks.includes(highlightedTask)
    ? [...collapsedTasks.slice(0, COLLAPSED_MATERIALS_COUNT - 1), highlightedTask]
    : collapsedTasks;
  const visibleTasks = hasHiddenMaterials && !materialsExpanded ? visibleCollapsedTasks : sortedTasks;

  return (
    <section className="flex flex-col gap-3 rounded-2xl border-2 border-slate-800 p-3 pl-10">
      <div className="flex min-w-0 items-center justify-between gap-2">
        <h3 className="min-w-0 truncate font-medium text-slate-200" title={group.title}>
          {group.title}
        </h3>

        <div className="flex shrink-0 items-center gap-1">
          {group.checklist && <ChecklistCount tasks={tasks} />}
          <GroupEditor day={day} group={group} />
        </div>
      </div>

      {visibleTasks.map((task) => (
        <TaskItem key={task.id} task={task} day={day} highlighted={highlightTarget === `task:${task.id}`} />
      ))}

      {hasHiddenMaterials && (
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

      <TaskEditor day={day} groupId={group.id} />
    </section>
  );
}
