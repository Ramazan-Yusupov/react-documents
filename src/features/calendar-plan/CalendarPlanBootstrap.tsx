import { useEffect } from 'react';

import { usePlanStore } from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';

/** Подготавливает реальные календарные даты после загрузки локального или облачного плана. */
export function CalendarPlanBootstrap() {
  const activityStartDate = useProgressStore((state) => state.startDate);
  const ensureCalendar = usePlanStore((state) => state.ensureCalendar);

  useEffect(() => {
    ensureCalendar(activityStartDate);
  }, [activityStartDate, ensureCalendar]);

  return null;
}
