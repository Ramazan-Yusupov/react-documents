import { useState } from 'react';

const DAYS_PER_PERIOD = 30;

export function useCalendarPeriod(selectedDay: number, totalDays: number) {
  const lastIndex = Math.max(0, Math.ceil(totalDays / DAYS_PER_PERIOD) - 1);
  const selectedIndex = Math.min(lastIndex, Math.floor((selectedDay - 1) / DAYS_PER_PERIOD));
  const [view, setView] = useState({ selectedDay, index: selectedIndex });
  const index = view.selectedDay === selectedDay ? Math.min(view.index, lastIndex) : selectedIndex;

  if (view.selectedDay !== selectedDay || view.index !== index) {
    setView({ selectedDay, index });
  }

  const periodStart = index * DAYS_PER_PERIOD + 1;
  return {
    periodStart,
    periodEnd: Math.min(periodStart + DAYS_PER_PERIOD - 1, totalDays),
    isFirstPeriod: index === 0,
    isLastPeriod: index === lastIndex,
    previousPeriod: () => setView({ selectedDay, index: Math.max(0, index - 1) }),
    nextPeriod: () => setView({ selectedDay, index: Math.min(lastIndex, index + 1) }),
  };
}
