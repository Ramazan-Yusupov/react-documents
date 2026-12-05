import { usePlanStore } from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';
import { Card, ErrorUI } from '@/shared/ui';

import { DayHeader } from './DayHeader';
import { DayProgress } from './DayProgress';

interface DaySummaryProps {
  day: number;
  onDayChange: (day: number) => void;
}

export function DaySummary({ day, onDayChange }: DaySummaryProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverride = usePlanStore((state) => state.dayOverrides[String(day)]);
  const startDate = useProgressStore((state) => state.startDate);
  const planDay = dayOverride ?? template.days.find((item) => item.day === day);

  if (!planDay) return <ErrorUI isError text={`Для дня ${day} нет данных`} />;

  return (
    <Card>
      <DayHeader
        day={planDay}
        startDate={startDate}
        totalDays={template.days.length}
        onChange={onDayChange}
      />
      <DayProgress day={planDay} />
    </Card>
  );
}
