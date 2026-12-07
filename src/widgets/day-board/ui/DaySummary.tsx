import { usePlanStore } from '@/entities/plan';
import { Card, ErrorUI } from '@/shared/ui';

import { DayProgress } from './DayProgress';

interface DaySummaryProps {
  day: number;
}

export function DaySummary({ day }: DaySummaryProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverride = usePlanStore((state) => state.dayOverrides[String(day)]);
  const planDay = dayOverride ?? template.days.find((item) => item.day === day);

  if (!planDay) return <ErrorUI isError text={`Для дня ${day} нет данных`} />;

  return (
    <Card>
      <DayProgress day={planDay} />
    </Card>
  );
}
