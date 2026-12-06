import { useMemo, useState } from 'react';
import { FaArrowRight, FaClockRotateLeft } from 'react-icons/fa6';
import { Link } from 'react-router-dom';

import { usePlanStore } from '@/entities/plan';
import { isTaskComplete, useProgressStore } from '@/entities/progress';
import { useRecentMaterials } from '@/features/recent-materials';
import { PAGES } from '@/shared/config';
import { Card } from '@/shared/ui';

interface QuickAccessProps {
  day: number;
}

type Tab = 'unfinished' | 'recent';

export function QuickAccess({ day }: QuickAccessProps) {
  const [tab, setTab] = useState<Tab>('unfinished');
  const template = usePlanStore((state) => state.template);
  const dayOverrides = usePlanStore((state) => state.dayOverrides);
  const completed = useProgressStore((state) => state.completed);
  const quantities = useProgressStore((state) => state.quantities);
  const recent = useRecentMaterials((state) => state.items);
  const currentDay = dayOverrides[String(day)] ?? template.days.find((item) => item.day === day);

  const allUnfinished = useMemo(
    () =>
      (currentDay?.tasks ?? []).filter((task) => !isTaskComplete(task, { completed, quantities })),
    [currentDay, completed, quantities],
  );
  const unfinished = allUnfinished.slice(0, 4);

  const recentItems = useMemo(
    () =>
      recent
        .map((item) => {
          const sourceDay =
            dayOverrides[String(item.day)] ??
            template.days.find((candidate) => candidate.day === item.day);
          const material = sourceDay?.tasks.find((task) => task.id === item.materialId);
          return material ? { ...item, material } : null;
        })
        .filter((item): item is NonNullable<typeof item> => Boolean(item))
        .slice(0, 4),
    [recent, dayOverrides, template.days],
  );

  return (
    <Card
      title="Быстрый доступ"
      titleSize="sm"
      titleClassName="px-2 py-0.5"
      className="gap-2 p-1"
      classNameChild="gap-2"
    >
      <div className="grid grid-cols-2 gap-1 rounded-xl bg-slate-950/70 p-1">
        <TabButton active={tab === 'unfinished'} onClick={() => setTab('unfinished')}>
          Не завершено
          {allUnfinished.length > 0 && (
            <span className="text-blue-300">{allUnfinished.length}</span>
          )}
        </TabButton>
        <TabButton active={tab === 'recent'} onClick={() => setTab('recent')}>
          Недавние
        </TabButton>
      </div>

      <div className="scrollbar-styled grid max-h-44 gap-2 overflow-y-auto overscroll-contain pr-1">
        {tab === 'unfinished' ? (
          unfinished.length > 0 ? (
            unfinished.map((material) => (
              <Link
                key={material.id}
                to={`/?day=${day}&highlight=task:${encodeURIComponent(material.id)}`}
                className="group flex min-w-0 items-center gap-2 rounded-lg border border-slate-800 px-2.5 py-1.5 transition hover:border-blue-500/60 hover:bg-blue-500/10"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-white">{material.title}</p>
                  <p className="text-[10px] text-slate-500">
                    {material.files?.length ?? 0} файлов · День {day}
                  </p>
                </div>
                <FaArrowRight className="shrink-0 text-slate-600 transition group-hover:text-blue-400" />
              </Link>
            ))
          ) : (
            <Empty text="Все материалы этого дня завершены." />
          )
        ) : recentItems.length > 0 ? (
          recentItems.map(({ day: recentDay, material, openedAt }) => (
            <Link
              key={`${recentDay}:${material.id}`}
              to={PAGES.MATERIAL(recentDay, material.id)}
              className="group flex min-w-0 items-center gap-2 rounded-lg border border-slate-800 px-2.5 py-1.5 transition hover:border-blue-500/60 hover:bg-blue-500/10"
            >
              <FaClockRotateLeft className="shrink-0 text-slate-500" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{material.title}</p>
                <p className="text-[10px] text-slate-500">
                  День {recentDay} · {formatRecentTime(openedAt)}
                </p>
              </div>
              <FaArrowRight className="shrink-0 text-slate-600 transition group-hover:text-blue-400" />
            </Link>
          ))
        ) : (
          <Empty text="Открытые материалы появятся здесь." />
        )}
      </div>
    </Card>
  );
}

function TabButton({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex items-center justify-center gap-2 rounded-lg px-2 py-1.5 text-[11px] font-semibold transition ${
        active ? 'bg-blue-500 text-white' : 'text-slate-400 hover:bg-white/5 hover:text-white'
      }`}
    >
      {children}
    </button>
  );
}

function Empty({ text }: { text: string }) {
  return (
    <p className="rounded-lg border border-dashed border-slate-800 p-2.5 text-[11px] text-slate-500">
      {text}
    </p>
  );
}

function formatRecentTime(value: string) {
  const elapsedMinutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (elapsedMinutes < 1) return 'только что';
  if (elapsedMinutes < 60) return `${elapsedMinutes} мин. назад`;
  const hours = Math.floor(elapsedMinutes / 60);
  if (hours < 24) return `${hours} ч. назад`;
  return new Intl.DateTimeFormat('ru-RU', { day: 'numeric', month: 'short' }).format(
    new Date(value),
  );
}
