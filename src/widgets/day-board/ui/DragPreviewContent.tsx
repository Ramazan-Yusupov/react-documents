import type { PlanContentOrderItem, PlanDay } from '@/entities/plan';

import { Card, Typography } from '@/shared/ui';

import { StandaloneTaskItem } from './StandaloneTaskItem';
import { GroupContentItem } from './GroupContentItem';
import { DayGoalWidget } from './DayGoalWidget';
import { getGroupTasks } from '../model/getGroupTasks';

interface DragPreviewContentProps {
  item: PlanContentOrderItem;
  day: number;
  planDay: PlanDay;
}

export function DragPreviewContent({ item, day, planDay }: DragPreviewContentProps) {
  if (item.type === 'group') {
    const group = planDay.groups.find((current) => current.id === item.id);

    if (!group) return null;

    const tasks = getGroupTasks(planDay.tasks, group.id);

    return (
      <div inert>
        <GroupContentItem day={day} group={group} tasks={tasks} />
      </div>
    );
  }

  if (item.type === 'task') {
    const task = planDay.tasks.find((current) => current.id === item.id);

    if (!task) return null;

    return (
      <div className="h-full min-w-0 rounded-2xl bg-slate-950">
        <StandaloneTaskItem task={task} day={day} />
      </div>
    );
  }

  const widget = planDay.widgets.find((current) => current.id === item.id);

  if (!widget) return null;
  if (widget.type === 'day-goal') return <DayGoalWidget day={day} widget={widget} />;
  return (
    <Card classNameMain="border-2 border-dotted border-amber-600 rounded-2xl p-4 pl-10">
      <Typography
        className="min-w-0 truncate"
        as="h6"
        align="start"
        tone="accent"
        text="Заметки дня"
      />

      <div className="mt-3">
        {widget.notes.trim() ? (
          <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-300">{widget.notes}</p>
        ) : (
          <Typography align="start" tone="muted">
            Пока нет заметок.
          </Typography>
        )}
      </div>
    </Card>
  );
}
