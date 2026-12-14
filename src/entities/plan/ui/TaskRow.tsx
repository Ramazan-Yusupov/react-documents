import { FaCheck, FaPaperclip } from 'react-icons/fa6';
import { Link } from 'react-router-dom';

import { PAGES } from '@/shared/config';
import type { PlanTask } from '../model/planSchema';

interface TaskRowProps {
  task: PlanTask;
  day: number;
  checked: boolean;
  onToggle: () => void;
}

export function TaskRow({ task, day, checked, onToggle }: TaskRowProps) {
  const files = task.files ?? [];
  const createdDate = formatCreatedDate(task.createdAt);

  return (
    <div className="flex min-w-0 items-center gap-3">
      <button
        type="button"
        role="checkbox"
        aria-checked={checked}
        aria-label={`${checked ? 'Снять отметку' : 'Отметить проверенным'}: ${task.title}`}
        onClick={onToggle}
        className={`flex size-5 shrink-0 items-center justify-center rounded border transition ${checked ? 'border-green-500 bg-green-500 text-white' : 'border-slate-500 hover:border-blue-400'}`}
      >
        {checked && <FaCheck size={11} />}
      </button>

      <Link
        to={PAGES.MATERIAL(day, task.id)}
        className="min-w-0 flex-1 rounded-lg px-1 py-1 outline-none hover:bg-white/5 focus-visible:ring-2 focus-visible:ring-blue-500/50"
      >
        <span
          className={`block truncate text-sm ${checked ? 'text-gray-400' : 'text-slate-100'}`}
          title={task.title}
        >
          {task.title}
        </span>
        <span className="flex items-center gap-1 text-xs text-gray-500">
          <FaPaperclip size={10} />
          {files.length
            ? `${files.length} файл${fileSuffix(files.length)}`
            : 'Файлы не прикреплены'}
          {createdDate && <span>· {createdDate}</span>}
        </span>
      </Link>
    </div>
  );
}

function formatCreatedDate(value?: string) {
  const [year, month, day] = value?.slice(0, 10).split('-') ?? [];
  if (!year || !month || !day) return '';
  return `${day}.${month}.${year.slice(-2)}`;
}

function fileSuffix(count: number) {
  const mod100 = count % 100;
  if (mod100 >= 11 && mod100 <= 14) return 'ов';
  const mod10 = count % 10;
  if (mod10 === 1) return '';
  if (mod10 >= 2 && mod10 <= 4) return 'а';
  return 'ов';
}
