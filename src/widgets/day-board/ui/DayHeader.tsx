import type { PlanDay } from '@/entities/plan';
import { addDays, formatDayMonth, getIsoWeekday, parseISODate, weekdayShort } from '@/shared/lib';
import { Typography } from '@/shared/ui';

interface DayHeaderProps {
  day: PlanDay;
  startDate: string;
}

export function DayHeader({ day, startDate }: DayHeaderProps) {
  const date = addDays(startDate, day.day - 1);
  const title = new Intl.DateTimeFormat('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(parseISODate(date));

  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div className="flex flex-col gap-1">
        <Typography as="h3" align="start" text={title} />

        <Typography
          as="span"
          align="start"
          tone="muted"
          text={`${weekdayShort(getIsoWeekday(date))}, ${formatDayMonth(date)}`}
        />
      </div>

    </div>
  );
}
