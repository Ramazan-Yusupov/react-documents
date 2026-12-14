import type { PlanTask } from '@/entities/plan';
import { ToggleTask } from '@/features/toggle-task';

import { TaskEditor } from '@/features/edit-plan-items';

interface TaskItemProps {
  task: PlanTask;
  day: number;
  className?: string;
  highlighted?: boolean;
}

export function TaskItem({
  task,
  day,
  className = 'rounded-lg border border-dashed border-slate-800 px-1.5 py-2 sm:px-3',
  highlighted = false,
}: TaskItemProps) {
  return (
    <div
      data-search-highlight={highlighted ? 'true' : undefined}
      className={`flex min-w-0 items-start gap-2 ${className} ${highlighted ? 'search-target-highlight' : ''}`}
    >
      <div className="min-w-0 flex-1">
        <ToggleTask task={task} day={day} />
      </div>

      <TaskEditor day={day} task={task} groupId={task.groupId ?? undefined} />
    </div>
  );
}
