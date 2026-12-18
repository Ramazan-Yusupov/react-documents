import { useSelectedDay } from '@/features/select-day';
import { DayBoard, DaySummary } from '@/widgets/day-board';
import { MonthStrip } from '@/widgets/month-strip';

/** Изолированная копия интерфейса «Сегодня» для проверки будущих изменений. */
export function TestTodayPage() {
  const { day, setDay } = useSelectedDay();
  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6 xl:h-[calc(100dvh-9rem)] xl:min-h-0 xl:overflow-hidden">
      <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 text-sm text-blue-100">
        <strong>Тест‑Сегодня.</strong> Здесь проверяются будущие изменения интерфейса. Рабочая
        страница «Сегодня» не изменена.
      </div>
      <div className="grid min-w-0 grid-cols-1 gap-4 sm:gap-6 xl:min-h-0 xl:flex-1 xl:grid-cols-[minmax(0,1.8fr)_minmax(280px,1fr)] xl:grid-rows-[auto_minmax(0,1fr)] xl:overflow-hidden">
        <section className="xl:col-start-2 xl:row-start-1">
          <DaySummary day={day} />
        </section>
        <section className="flex min-w-0 flex-col xl:col-start-1 xl:row-span-2 xl:row-start-1 xl:min-h-0 xl:overflow-hidden">
          <DayBoard day={day} experimentalTree />
        </section>
        <aside className="flex min-w-0 flex-col gap-4 sm:gap-6 xl:col-start-2 xl:row-start-2 xl:min-h-0 xl:overflow-hidden">
          <MonthStrip selected={day} onSelect={setDay} />
        </aside>
      </div>
    </div>
  );
}
