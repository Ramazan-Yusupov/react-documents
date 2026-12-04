import { type PlanTask, TaskRow } from '@/entities/plan';
import { isTaskComplete, useProgressStore } from '@/entities/progress';

interface ToggleTaskProps {
  task: PlanTask;
  day: number;
}

export function ToggleTask({ task, day }: ToggleTaskProps) {
  const checked = useProgressStore((state) => isTaskComplete(task, state));
  const toggleTask = useProgressStore((state) => state.toggleTask);

  const handleToggle = () => {
    toggleTask(task.id);
  };

  return <TaskRow task={task} day={day} checked={checked} onToggle={handleToggle} />;
}
