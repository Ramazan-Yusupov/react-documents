import { useCalendarPeriod } from '@/features/select-day';
import { usePlanStore } from '@/entities/plan';
import {
  getCurrentDay,
  isDayComplete,
  requiredProgress,
  useProgressStore,
} from '@/entities/progress';
import { WEEKDAYS_SHORT, getIsoWeekday, todayISO } from '@/shared/lib';
import { Calendar, type CalendarCell, Card } from '@/shared/ui';
import { useMemo } from 'react';
import { FaChevronLeft, FaChevronRight } from 'react-icons/fa';

interface MonthStripProps {
  selected: number;
  onSelect: (day: number) => void;
}

function addDaysToISODate(dateString: string, days: number): string {
  const [year, month, day] = dateString.split('-').map(Number);

  if (
    year === undefined ||
    month === undefined ||
    day === undefined ||
    !Number.isFinite(year) ||
    !Number.isFinite(month) ||
    !Number.isFinite(day)
  ) {
    return dateString;
  }

  const date = new Date(Date.UTC(year, month - 1, day));
  date.setUTCDate(date.getUTCDate() + days);

  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, '0'),
    String(date.getUTCDate()).padStart(2, '0'),
  ].join('-');
}

export function MonthStrip({ selected, onSelect }: MonthStripProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverrides = usePlanStore((state) => state.dayOverrides);

  const startDate = useProgressStore((state) => state.startDate);
  const completed = useProgressStore((state) => state.completed);
  const quantities = useProgressStore((state) => state.quantities);
  const microBreaks = useProgressStore((state) => state.microBreaks);

  const totalDays = template.days.length;
  const { periodStart, periodEnd, isFirstPeriod, isLastPeriod, previousPeriod, nextPeriod } =
    useCalendarPeriod(selected, totalDays);

  const current = getCurrentDay(startDate, todayISO(), totalDays);

  const cells = useMemo<CalendarCell[]>(() => {
    const snapshot = { completed, quantities, microBreaks };
    const days = template.days.map((item) => dayOverrides[String(item.day)] ?? item);

    return days.map((day) => {
      const { done } = requiredProgress(day, snapshot);
      let status: CalendarCell['status'] = 'future';

      if (isDayComplete(day, snapshot)) {
        status = 'done';
      } else if (done > 0) {
        status = 'partial';
      } else if (!current.isBeforeStart && day.day < current.day) {
        status = 'missed';
      }

      return { value: day.day, status, hint: `День ${day.day}` };
    });
  }, [
    template.days,
    dayOverrides,
    completed,
    quantities,
    microBreaks,
    current.day,
    current.isBeforeStart,
  ]);

  const visibleCells = useMemo(
    () => cells.filter((cell) => cell.value >= periodStart && cell.value <= periodEnd),
    [cells, periodStart, periodEnd],
  );

  const periodStartDate = useMemo(
    () => addDaysToISODate(startDate, periodStart - 1),
    [startDate, periodStart],
  );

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
            onClick={previousPeriod}
            disabled={isFirstPeriod}
            aria-label="Предыдущие 30 дней"
            className="flex-center rounded-md p-1.5 text-gray-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <FaChevronLeft size={12} />
          </button>

          <span className="whitespace-nowrap text-xs font-medium text-gray-300">
            Дни {periodStart}–{periodEnd}
          </span>

          <button
            type="button"
            onClick={nextPeriod}
            disabled={isLastPeriod}
            aria-label="Следующие 30 дней"
            className="flex-center rounded-md p-1.5 text-gray-400 transition-colors hover:bg-white/10 hover:text-white disabled:cursor-not-allowed disabled:opacity-30"
          >
            <FaChevronRight size={12} />
          </button>
        </div>
      }
    >
      <Calendar
        compact
        cells={visibleCells}
        selected={selected}
        today={current.isBeforeStart ? undefined : current.day}
        onSelect={onSelect}
        leading={getIsoWeekday(periodStartDate) - 1}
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
          Будущий
        </span>
      </div>
    </Card>
  );
}
