import { usePlanStore } from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';
import { clamp, diffDays, todayISO } from '@/shared/lib';
import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/** Выбранный день плана хранится в адресе (?day=5). */
export function useSelectedDay() {
  const [params, setParams] = useSearchParams();

  const startDate = useProgressStore((state) => state.startDate);
  const totalDays = usePlanStore((state) => state.template.days.length);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate) ?? startDate;
  const currentDay = clamp(diffDays(calendarStartDate, todayISO()) + 1, 1, totalDays);

  const fromUrl = Number(params.get('day'));

  const day =
    Number.isInteger(fromUrl) && fromUrl >= 1 && fromUrl <= totalDays ? fromUrl : currentDay;

  const setDay = useCallback(
    (next: number) => {
      const safe = clamp(next, 1, totalDays);

      setParams(safe === currentDay ? {} : { day: String(safe) }, { replace: true });
    },
    [currentDay, setParams, totalDays],
  );

  return { day, setDay, currentDay };
}
