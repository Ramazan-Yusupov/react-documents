import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FaCalendarDay,
  FaFile,
  FaFolderOpen,
  FaMagnifyingGlass,
  FaNoteSticky,
  FaXmark,
} from 'react-icons/fa6';
import { Link } from 'react-router-dom';

import {
  usePlanStore,
  type MaterialFile,
  type PlanDay,
  type PlanGroup,
  type PlanTask,
  type PlanWidget,
} from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';
import { revealSuperadminNavigation } from '@/features/admin';
import {
  ensureLocalMaterialFilesIndexed,
  searchMaterialFileText,
  type FileIndexingProgress,
  type FileTextSearchMatch,
} from '@/features/material-files';
import { PAGES } from '@/shared/config';
import { addDays, formatShortDate, parseISODate } from '@/shared/lib';
import { IconButton, Input, toast } from '@/shared/ui';
import { createDateMatcher } from '../model/dateSearch';

interface MaterialSearchProps {
  active: boolean;
  query: string;
  onActivate: () => void;
  onQueryChange: (query: string) => void;
  onClose: () => void;
}

const EMPTY_FILE_TEXT_MATCHES = new Map<string, FileTextSearchMatch>();

type SearchResult =
  | { type: 'day'; day: number; date: string; planDay: PlanDay }
  | { type: 'group'; day: number; group: PlanGroup }
  | {
      type: 'material';
      day: number;
      material: PlanTask;
      groupTitle?: string;
      titleMatches: boolean;
      matchingFiles: Array<{ file: MaterialFile; contentMatch?: FileTextSearchMatch }>;
    }
  | { type: 'widget'; day: number; widget: PlanWidget; text: string };

export function MaterialSearch({
  active,
  query,
  onActivate,
  onQueryChange,
  onClose,
}: MaterialSearchProps) {
  const template = usePlanStore((state) => state.template);
  const dayOverrides = usePlanStore((state) => state.dayOverrides);
  const activityStartDate = useProgressStore((state) => state.startDate);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate) ?? activityStartDate;
  const normalizedQuery = query.trim().toLocaleLowerCase('ru-RU');
  const dateMatcher = useMemo(() => createDateMatcher(normalizedQuery), [normalizedQuery]);
  const [fileTextMatches, setFileTextMatches] = useState<Map<string, FileTextSearchMatch>>(
    () => new Map(),
  );
  const [fileTextMatchesQuery, setFileTextMatchesQuery] = useState('');
  const [fileSearchPending, setFileSearchPending] = useState(false);
  const [indexingProgress, setIndexingProgress] = useState<FileIndexingProgress | null>(null);
  const allFiles = useMemo(
    () =>
      template.days.flatMap((templateDay) => {
        const day = dayOverrides[String(templateDay.day)] ?? templateDay;
        return day.tasks.flatMap((material) => material.files ?? []);
      }),
    [dayOverrides, template.days],
  );

  useEffect(() => {
    if (!active || !normalizedQuery) return;

    let cancelled = false;
    const timer = window.setTimeout(() => {
      setFileSearchPending(true);
      void ensureLocalMaterialFilesIndexed(allFiles, (progress) => {
        if (!cancelled) setIndexingProgress(progress.total > 0 ? progress : null);
      })
        .then(() => searchMaterialFileText(query, allFiles))
        .then((matches) => {
          if (!cancelled) {
            setFileTextMatches(matches);
            setFileTextMatchesQuery(normalizedQuery);
          }
        })
        .finally(() => {
          if (!cancelled) {
            setFileSearchPending(false);
            setIndexingProgress(null);
          }
        });
    }, 250);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [active, allFiles, normalizedQuery, query]);

  const currentFileTextMatches =
    fileTextMatchesQuery === normalizedQuery ? fileTextMatches : EMPTY_FILE_TEXT_MATCHES;

  const revealAdmin = () => {
    const possibleCode = query.trim();
    if (!possibleCode) return;
    void revealSuperadminNavigation(possibleCode)
      .then(({ revealed }) => {
        if (!revealed) return;
        window.dispatchEvent(new Event('superadmin-navigation-revealed'));
        onQueryChange('');
        onClose();
        toast.success('Административный раздел открыт для текущей сессии.');
      })
      .catch(() => undefined);
  };

  const results = useMemo<SearchResult[]>(() => {
    if (!normalizedQuery) return [];

    const contentResults = template.days.flatMap<SearchResult>((templateDay) => {
      const day = dayOverrides[String(templateDay.day)] ?? templateDay;
      const groupResults = day.groups
        .filter((group) => group.title.toLocaleLowerCase('ru-RU').includes(normalizedQuery))
        .map((group) => ({ type: 'group' as const, day: day.day, group }));
      const materialResults = day.tasks.flatMap((material) => {
        const titleMatches = material.title.toLocaleLowerCase('ru-RU').includes(normalizedQuery);
        const matchingFiles = (material.files ?? []).flatMap((file) => {
          const nameMatches = file.name.toLocaleLowerCase('ru-RU').includes(normalizedQuery);
          const contentMatch = currentFileTextMatches.get(file.id);
          return nameMatches || contentMatch ? [{ file, contentMatch }] : [];
        });

        if (!titleMatches && matchingFiles.length === 0) return [];

        return [
          {
            type: 'material' as const,
            day: day.day,
            material,
            groupTitle: material.groupId
              ? day.groups.find((group) => group.id === material.groupId)?.title
              : undefined,
            titleMatches,
            matchingFiles,
          },
        ];
      });
      const widgetResults = day.widgets.flatMap((widget) => {
        const searchableText =
          widget.type === 'day-notes' ? widget.notes : (widget.goal?.title ?? '');
        if (!searchableText.toLocaleLowerCase('ru-RU').includes(normalizedQuery)) return [];
        return [{ type: 'widget' as const, day: day.day, widget, text: searchableText }];
      });

      return [...groupResults, ...materialResults, ...widgetResults];
    });

    const dateResults = dateMatcher
      ? template.days.flatMap<SearchResult>((templateDay) => {
          const day = dayOverrides[String(templateDay.day)] ?? templateDay;
          const date = addDays(calendarStartDate, day.day - 1);
          return dateMatcher(date)
            ? [{ type: 'day' as const, day: day.day, date, planDay: day }]
            : [];
        })
      : [];

    return [...contentResults, ...dateResults];
  }, [
    calendarStartDate,
    currentFileTextMatches,
    dateMatcher,
    dayOverrides,
    normalizedQuery,
    template.days,
  ]);

  return (
    <>
      <div className="flex items-center gap-2">
        <Input
          aria-label="Поиск по всем дням"
          placeholder="Поиск карточек, материалов, заметок, файлов и дат..."
          value={query}
          onFocus={onActivate}
          onChange={(event) => onQueryChange(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') revealAdmin();
          }}
          onClear={() => onQueryChange('')}
          iconLeft={<FaMagnifyingGlass size={14} />}
          wrapperClassName="min-w-0 flex-1"
        />
        {active && (
          <IconButton
            size="md"
            variant="ghost"
            ariaLabel="Закрыть поиск"
            icon={<FaXmark />}
            onClick={onClose}
          />
        )}
      </div>

      {active && (
        <div className="min-h-64 flex-1 overflow-y-auto pr-1 scrollbar-styled">
          {!normalizedQuery && (
            <SearchMessage>Введите текст для поиска по всем дням.</SearchMessage>
          )}
          {normalizedQuery && results.length === 0 && (
            <SearchMessage>
              {indexingProgress ? (
                <FirstIndexingMessage progress={indexingProgress} />
              ) : fileSearchPending ? (
                'Ищем в распознанном тексте файлов…'
              ) : (
                'Совпадений не найдено.'
              )}
            </SearchMessage>
          )}

          {results.length > 0 && (
            <div className="space-y-2">
              {indexingProgress && <FirstIndexingMessage progress={indexingProgress} compact />}
              <p className="text-xs text-gray-500">Найдено результатов: {results.length}</p>
              {results.map((result) => {
                if (result.type === 'day') {
                  const notesCount = result.planDay.widgets.filter(
                    (widget) => widget.type === 'day-notes' && widget.notes.trim(),
                  ).length;
                  return (
                    <SearchLink
                      key={`day-${result.day}`}
                      to={`/?day=${result.day}`}
                      onClick={onClose}
                      icon={<FaCalendarDay />}
                      title={formatShortDate(result.date)}
                      date={new Intl.DateTimeFormat('ru-RU', { weekday: 'short' }).format(
                        parseISODate(result.date),
                      )}
                      label={`Карточек: ${result.planDay.groups.length} · материалов: ${result.planDay.tasks.length} · заметок: ${notesCount}`}
                    />
                  );
                }

                if (result.type === 'group') {
                  return (
                    <SearchLink
                      key={`group-${result.day}-${result.group.id}`}
                      to={dayTarget(result.day, 'group', result.group.id)}
                      onClick={onClose}
                      icon={<FaFolderOpen />}
                      title={result.group.title}
                      date={formatShortDate(addDays(calendarStartDate, result.day - 1))}
                      label="Карточка"
                    />
                  );
                }

                if (result.type === 'widget') {
                  return (
                    <SearchLink
                      key={`widget-${result.day}-${result.widget.id}`}
                      to={dayTarget(result.day, 'widget', result.widget.id)}
                      onClick={onClose}
                      icon={<FaNoteSticky />}
                      title={result.widget.type === 'day-notes' ? 'Заметка дня' : 'Цель дня'}
                      date={formatShortDate(addDays(calendarStartDate, result.day - 1))}
                      label={result.text}
                    />
                  );
                }

                return (
                  <div
                    key={`material-${result.day}-${result.material.id}`}
                    className="rounded-xl border border-dashed border-slate-700 p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <Link
                        to={dayTarget(result.day, 'task', result.material.id)}
                        onClick={onClose}
                        className="min-w-0 truncate text-sm font-medium text-slate-100 hover:text-yellow-300"
                      >
                        {result.material.title}
                      </Link>
                      <span className="shrink-0 text-xs text-blue-300">
                        {formatShortDate(addDays(calendarStartDate, result.day - 1))}
                      </span>
                    </div>
                    <p className="mt-1 truncate text-xs text-gray-500">
                      {result.groupTitle ? `Карточка «${result.groupTitle}»` : 'Отдельный материал'}
                    </p>
                    {result.titleMatches && (
                      <Link
                        to={dayTarget(result.day, 'task', result.material.id)}
                        onClick={onClose}
                        className="mt-2 block rounded-lg px-2 py-1.5 text-xs text-gray-300 hover:bg-yellow-400/10 hover:text-yellow-200"
                      >
                        Перейти к материалу
                      </Link>
                    )}
                    {result.matchingFiles.length > 0 && (
                      <div className="mt-2 grid gap-1">
                        {result.matchingFiles.map(({ file, contentMatch }) => (
                          <Link
                            key={file.id}
                            to={`${PAGES.MATERIAL(result.day, result.material.id)}?file=${encodeURIComponent(file.id)}&highlight=1`}
                            onClick={onClose}
                            className="flex min-w-0 items-center gap-2 rounded-lg px-2 py-1.5 text-xs text-gray-400 transition hover:bg-yellow-400/10 hover:text-yellow-200"
                          >
                            <FaFile className="shrink-0" size={11} />
                            <span className="min-w-0">
                              <span className="block truncate">{file.name}</span>
                              {contentMatch && (
                                <span className="mt-0.5 line-clamp-2 block text-[11px] text-blue-300">
                                  Найдено в тексте: {contentMatch.snippet}
                                </span>
                              )}
                            </span>
                          </Link>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function dayTarget(day: number, type: 'group' | 'task' | 'widget', id: string) {
  return `/?day=${day}&highlight=${type}:${encodeURIComponent(id)}`;
}

function SearchMessage({ children }: { children: ReactNode }) {
  return (
    <div className="flex min-h-64 items-center justify-center px-6 text-center text-sm text-gray-500">
      {children}
    </div>
  );
}

function FirstIndexingMessage({
  progress,
  compact = false,
}: {
  progress: FileIndexingProgress;
  compact?: boolean;
}) {
  return (
    <div
      className={
        compact
          ? 'rounded-xl border border-blue-500/30 bg-blue-500/5 p-3 text-xs text-blue-200'
          : 'max-w-md space-y-2 text-blue-200'
      }
      role="status"
    >
      <p className="font-medium">Первое распознавание — обычно около 25 секунд</p>
      <p className="text-gray-400">
        Обработано файлов: {progress.processed} из {progress.total}
        {progress.currentFileName ? ` · ${progress.currentFileName}` : ''}
      </p>
      {!compact && (
        <p className="text-xs text-gray-500">
          Не закрывайте страницу. Повторный поиск будет выполняться по готовому индексу.
        </p>
      )}
    </div>
  );
}

function SearchLink({
  to,
  onClick,
  icon,
  title,
  date,
  label,
}: {
  to: string;
  onClick: () => void;
  icon: ReactNode;
  title: string;
  date: string;
  label: string;
}) {
  return (
    <Link
      to={to}
      onClick={onClick}
      className="block rounded-xl border border-dashed border-slate-700 p-3 transition hover:border-yellow-400 hover:bg-yellow-400/5"
    >
      <div className="flex items-start justify-between gap-3">
        <span className="flex min-w-0 items-center gap-2 truncate text-sm font-medium text-slate-100">
          {icon}
          {title}
        </span>
        <span className="shrink-0 text-xs text-blue-300">{date}</span>
      </div>
      <p className="mt-1 line-clamp-2 text-xs text-gray-500">{label}</p>
    </Link>
  );
}
