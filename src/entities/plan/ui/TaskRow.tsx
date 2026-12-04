import { Checkbox } from '@/shared/ui';
import type { PlanTask } from '../model/planSchema';

interface TaskRowProps {
  task: PlanTask;
  checked: boolean;
  onToggle: () => void;
}

export function TaskRow({ task, checked, onToggle }: TaskRowProps) {
  return (
    <Checkbox
      checked={checked}
      onChange={onToggle}
      label={
        <span className="block truncate" title={task.title}>
          {task.title}
        </span>
      }
      description={checked ? 'Материал проверен' : 'Нажмите на название для просмотра материалов'}
      className={'max-sm:gap-x-1.5'}
    />
  );
}
