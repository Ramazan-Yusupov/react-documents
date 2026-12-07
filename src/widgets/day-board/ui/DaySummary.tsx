import { usePlanStore } from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';
import { Card, ErrorUI } from '@/shared/ui';

import { DayHeader } from './DayHeader';
import { DayProgress } from './DayProgress';

interface DaySummaryProps {
  day: number;
}

export function DaySummary({ day }: DaySummaryProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverride = usePlanStore((state) => state.dayOverrides[String(day)]);
  const startDate = useProgressStore((state) => state.startDate);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate) ?? startDate;
  const planDay = dayOverride ?? template.days.find((item) => item.day === day);

  if (!planDay) return <ErrorUI isError text={`Для дня ${day} нет данных`} />;

  return (
    <Card>
      <DayHeader
        day={planDay}
        startDate={calendarStartDate}
      />
      <DayProgress day={planDay} />
    </Card>
  );
}
