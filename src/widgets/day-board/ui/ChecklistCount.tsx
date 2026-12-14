import type { PlanTask } from '@/entities/plan';
import { isTaskComplete, useProgressStore } from '@/entities/progress';

export function ChecklistCount({ tasks }: { tasks: PlanTask[] }) {
  const done = useProgressStore(
    (state) => tasks.filter((task) => isTaskComplete(task, state)).length,
  );
  return (
    <span className="shrink-0 text-xs tabular-nums text-slate-400">
      <span className="sr-only">Проверено материалов: </span>
      {done}/{tasks.length}
    </span>
  );
}
