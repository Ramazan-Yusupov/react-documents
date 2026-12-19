import { usePlanStore } from '@/entities/plan';
import { isDayComplete, requiredProgress, useProgressStore } from '@/entities/progress';
import {
  WEEKDAYS_SHORT,
  addDays,
  diffDays,
  getIsoWeekday,
  parseISODate,
  todayISO,
  toISODate,
} from '@/shared/lib';
import { Calendar, type CalendarCell, Card } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';

interface MonthStripProps {
  selected: number;
  onSelect: (day: number) => void;
}

const monthKey = (iso: string) => iso.slice(0, 7);

function shiftMonth(key: string, offset: number) {
  const [year = 1970, month = 1] = key.split('-').map(Number);
  return toISODate(new Date(year, month - 1 + offset, 1)).slice(0, 7);
}

function monthBounds(key: string) {
  const [year = 1970, month = 1] = key.split('-').map(Number);
  return {
    first: toISODate(new Date(year, month - 1, 1)),
    last: toISODate(new Date(year, month, 0)),
  };
}

function monthTitle(key: string) {
  const value = new Intl.DateTimeFormat('ru-RU', { month: 'long', year: 'numeric' }).format(
    parseISODate(monthBounds(key).first),
  );
  return value.charAt(0).toUpperCase() + value.slice(1);
}

export function MonthStrip({ selected, onSelect }: MonthStripProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverrides = usePlanStore((state) => state.dayOverrides);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate);
  const activityStartDate = useProgressStore((state) => state.startDate);
  const completed = useProgressStore((state) => state.completed);
  const quantities = useProgressStore((state) => state.quantities);
  const microBreaks = useProgressStore((state) => state.microBreaks);
  const origin = calendarStartDate ?? activityStartDate;
  const selectedMonth = monthKey(addDays(origin, selected - 1));
  const [view, setView] = useState({ selectedMonth, month: selectedMonth });
  const visibleMonth = view.selectedMonth === selectedMonth ? view.month : selectedMonth;
  if (view.selectedMonth !== selectedMonth) setView({ selectedMonth, month: selectedMonth });

  const lastPlanDate = addDays(origin, Math.max(0, template.days.length - 1));
  const firstMonth = monthKey(origin);
  const lastMonth = monthKey(lastPlanDate);
  const bounds = monthBounds(visibleMonth);
  const visibleStart = bounds.first < origin ? origin : bounds.first;
  const visibleEnd = bounds.last > lastPlanDate ? lastPlanDate : bounds.last;
  const firstDay = diffDays(origin, visibleStart) + 1;
  const lastDay = diffDays(origin, visibleEnd) + 1;
  const today = todayISO();
  const todayDay = diffDays(origin, today) + 1;

  const cells = useMemo<CalendarCell[]>(() => {
    const snapshot = { completed, quantities, microBreaks };
    const result: CalendarCell[] = [];
    for (let dayNumber = firstDay; dayNumber <= lastDay; dayNumber += 1) {
      const planDay =
        dayOverrides[String(dayNumber)] ?? template.days.find((item) => item.day === dayNumber);
      if (!planDay) continue;
      const date = addDays(origin, dayNumber - 1);
      const { done, total } = requiredProgress(planDay, snapshot);
      const hasFiles = planDay.tasks.some((task) => (task.files?.length ?? 0) > 0);
      const hasContent =
        planDay.groups.length > 0 || planDay.tasks.length > 0 || planDay.widgets.length > 0;
      let status: CalendarCell['status'] = 'future';
      if (isDayComplete(planDay, snapshot)) status = 'done';
      else if (done > 0) status = 'partial';
      else if (total > 0 && date >= activityStartDate && date < today) status = 'missed';

      result.push({
        value: dayNumber,
        label: Number(date.slice(8, 10)),
        status,
        marker: hasFiles ? 'files' : hasContent ? 'content' : undefined,
        hint: new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(parseISODate(date)),
      });
    }
    return result;
  }, [
    activityStartDate,
    completed,
    dayOverrides,
    firstDay,
    lastDay,
    microBreaks,
    origin,
    quantities,
    template.days,
    today,
  ]);

  return (
    <Card
      title="Активность"
      titleSize="sm"
      titleClassName="px-2 py-0.5"
      className="gap-2 p-1"
      classNameChild="gap-2 p-1"
      headerRight={
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setView({ selectedMonth, month: shiftMonth(visibleMonth, -1) })}
            disabled={visibleMonth <= firstMonth}
            aria-label="Предыдущий месяц"
            className="flex-center rounded-md p-1.5 text-gray-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <FaChevronLeft size={12} />
          </button>
          <span className="min-w-32 whitespace-nowrap text-center text-xs font-medium text-gray-300">
            {monthTitle(visibleMonth)}
          </span>
          <button
            type="button"
            onClick={() => setView({ selectedMonth, month: shiftMonth(visibleMonth, 1) })}
            disabled={visibleMonth >= lastMonth}
            aria-label="Следующий месяц"
            className="flex-center rounded-md p-1.5 text-gray-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <FaChevronRight size={12} />
          </button>
        </div>
      }
    >
      <Calendar
        compact
        cells={cells}
        selected={selected}
        today={todayDay >= 1 && todayDay <= template.days.length ? todayDay : undefined}
        onSelect={onSelect}
        leading={getIsoWeekday(visibleStart) - 1}
        weekdays={WEEKDAYS_SHORT}
      />
      <div className="flex flex-wrap gap-x-2.5 gap-y-1 text-[10px] text-gray-400">
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-green-500" />
          Выполнен
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-yellow-400" />
          Частично
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-red-400" />
          Пропущен
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-gray-500" />
          Без активности
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-gray-400" />
          Есть содержимое
        </span>
        <span className="flex items-center gap-1">
          <span className="size-1.5 rounded-full bg-violet-400" />
          Есть файлы
        </span>
      </div>
    </Card>
  );
}
