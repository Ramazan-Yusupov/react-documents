import { type PlanTask, TaskRow } from '@/entities/plan';
import { isTaskComplete, useProgressStore } from '@/entities/progress';

interface ToggleTaskProps {
  task: PlanTask;
}

export function ToggleTask({ task }: ToggleTaskProps) {
  const checked = useProgressStore((state) => isTaskComplete(task, state));
  const toggleTask = useProgressStore((state) => state.toggleTask);

  const handleToggle = () => {
    toggleTask(task.id);
  };

  return <TaskRow task={task} checked={checked} onToggle={handleToggle} />;
}
