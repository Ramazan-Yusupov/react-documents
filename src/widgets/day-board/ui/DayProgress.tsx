import type { PlanDay } from '@/entities/plan';
import { isDayComplete, requiredProgress, useProgressStore } from '@/entities/progress';
import { Progress } from '@/shared/ui';
import { useMemo } from 'react';

export function DayProgress({ day }: { day: PlanDay }) {
  const completed = useProgressStore((state) => state.completed);

  const stats = useMemo(() => {
    const snapshot = { completed, quantities: {}, microBreaks: {} };

    return {
      progress: requiredProgress(day, snapshot),
      isComplete: isDayComplete(day, snapshot),
    };
  }, [completed, day]);

  return (
    <div className="flex flex-col gap-2">
      <Progress
        value={stats.progress.done}
        max={Math.max(stats.progress.total, 1)}
        label="Проверено материалов"
        showValue
        valueText={`${stats.progress.done} из ${stats.progress.total}`}
        color={stats.isComplete ? 'green' : 'blue'}
      />
    </div>
  );
}
