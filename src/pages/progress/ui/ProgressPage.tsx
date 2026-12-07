import { useMemo } from 'react';

import { usePlanStore } from '@/entities/plan';
import { isDayComplete, isTaskComplete, requiredProgress, useProgressStore } from '@/entities/progress';
import { useSelectedDay } from '@/features/select-day';
import { Badge, Card, Progress, Typography } from '@/shared/ui';
import { addDays, diffDays, formatShortDate, todayISO } from '@/shared/lib';

export function ProgressPage() {
  const { day, setDay } = useSelectedDay();
  const template = usePlanStore((state) => state.template);
  const dayOverrides = usePlanStore((state) => state.dayOverrides);
  const activityStartDate = useProgressStore((state) => state.startDate);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate) ?? activityStartDate;
  const completed = useProgressStore((state) => state.completed);

  const allDays = useMemo(
    () => template.days.map((item) => dayOverrides[String(item.day)] ?? item),
    [template.days, dayOverrides],
  );
  const activityStartDay = Math.max(1, diffDays(calendarStartDate, activityStartDate) + 1);
  const currentDay = Math.min(template.days.length, diffDays(calendarStartDate, todayISO()) + 1);
  const days = allDays.filter(
    (item) => item.day >= activityStartDay && item.day <= currentDay,
  );
  const snapshot = useMemo(() => ({ completed, quantities: {}, microBreaks: {} }), [completed]);
  const materials = days.flatMap((item) => item.tasks);
  const checked = materials.filter((item) => isTaskComplete(item, snapshot)).length;
  const cards = days.reduce((sum, item) => sum + item.groups.length, 0);
  const activeDays = days.filter((item) => item.tasks.length > 0);
  const fullyCheckedDays = activeDays.filter((item) => isDayComplete(item, snapshot)).length;
  const selectedDay = allDays.find((item) => item.day === day);
  const selected = selectedDay ? requiredProgress(selectedDay, snapshot) : { done: 0, total: 0 };

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <header className="flex flex-col gap-1">
        <Typography as="h2" align="start">Статистика проверки</Typography>
        <Typography align="start" tone="muted">Состояние карточек и материалов по дням</Typography>
      </header>

      <section className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <Card title="Проверено материалов">
          <Typography as="h2" align="start" className="text-blue-400">{checked} из {materials.length}</Typography>
          <Progress value={checked} max={materials.length || 1} color="green" />
        </Card>
        <Card title="Карточки">
          <Typography as="h2" align="start">{cards}</Typography>
          <Typography align="start" tone="muted" className="text-xs">Во всех днях</Typography>
        </Card>
        <Card title="Полностью проверено">
          <Typography as="h2" align="start">{fullyCheckedDays} из {activeDays.length}</Typography>
          <Typography align="start" tone="muted" className="text-xs">Дней с материалами</Typography>
        </Card>
      </section>

      <Card title={formatShortDate(addDays(calendarStartDate, day - 1))} headerRight={
        <Badge color={selected.done === selected.total && selected.total > 0 ? 'green' : 'gray'}
          text={selected.done === selected.total && selected.total > 0 ? 'Проверено' : 'В процессе'} />
      }>
        <div className="flex items-center justify-between gap-3">
          <Typography align="start" tone="muted">Материалы</Typography>
          <Typography>{selected.done} из {selected.total}</Typography>
        </div>
        <Progress value={selected.done} max={selected.total || 1} color="green" size="lg" />
      </Card>

      <Card title="Дни">
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-10">
          {days.map((item) => {
            const progress = requiredProgress(item, snapshot);
            const done = progress.total > 0 && progress.done === progress.total;
            return (
              <button key={item.day} type="button" onClick={() => setDay(item.day)}
                aria-label={`${formatShortDate(addDays(calendarStartDate, item.day - 1))}: проверено ${progress.done} из ${progress.total}`}
                className={`rounded-lg border px-2 py-2 text-sm transition ${item.day === day ? 'border-blue-400' : 'border-white/10'} ${done ? 'bg-green-500/15 text-green-300' : 'bg-white/5 text-gray-300'}`}>
                {formatShortDate(addDays(calendarStartDate, item.day - 1)).slice(0, 5)}
              </button>
            );
          })}
        </div>
      </Card>
    </div>
  );
}
