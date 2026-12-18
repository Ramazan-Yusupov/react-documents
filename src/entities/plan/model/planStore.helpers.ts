import {
  planContentOrderItemSchema,
  planGroupSchema,
  planTaskSchema,
  planWidgetSchema,
} from './planSchema';

import type {
  PlanContentOrderItem,
  PlanDay,
  PlanGroup,
  PlanTask,
  PlanWidget,
  UserPlanData,
} from './planSchema';

import type { TaskInput } from './planStore.types';
import { diffDays, todayISO } from '@/shared/lib';

export const MAX_TASKS_PER_GROUP = 50;
export const PLAN_DAYS_COUNT = 30;
export const CALENDAR_SCHEMA_VERSION = 7;

const STARTER_GROUP_ID = 'starter-morning';
const STARTER_TASK_ID = 'starter-create-plan';

export const createId = () =>
  globalThis.crypto?.randomUUID?.() ??
  `id-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function createStarterDay(day: number): PlanDay {
  return {
    day,
    groups: [{ id: STARTER_GROUP_ID, title: 'Основные материалы' }],
    tasks: [
      {
        id: `${STARTER_TASK_ID}-day-${day}`,
        originId: STARTER_TASK_ID,
        title: 'Первый материал',
        durationMin: 5,
        xp: 5,
        required: true,
        groupId: STARTER_GROUP_ID,
        files: [],
      },
    ],
    widgets: [],
    contentOrder: [{ type: 'group', id: STARTER_GROUP_ID }],
  };
}

/** Старые виджеты без seriesId остаются совместимыми: их серия равна id. */
export function getWidgetSeriesId(widget: PlanWidget): string {
  return widget.seriesId ?? widget.id;
}

/**
 * Возвращает общий идентификатор экземпляров карточки.
 *
 * В ранних версиях originId мог отсутствовать или ошибочно сохраняться вместе
 * с суффиксом конкретного дня. Удаление суффикса сохраняет совместимость со
 * старыми карточками и не связывает между собой карточки только по названию.
 */
export function getTaskSeriesId(task: Pick<PlanTask, 'id' | 'originId'>): string {
  return (task.originId ?? task.id).replace(/-day-\d+$/, '');
}

/** Переносит содержимое старых Accordion-виджетов в заметки дня. */
function migrateLegacyWidgetData(data: unknown): unknown {
  if (!isRecord(data)) return data;

  const migrateDay = (day: unknown): unknown => {
    if (!isRecord(day) || !Array.isArray(day.widgets)) return day;

    const widgets = day.widgets.map((widget) => {
      if (!isRecord(widget)) return widget;

      const { accordionItems, ...widgetWithoutAccordion } = widget;

      if (widget.type === 'accordion') {
        const migratedNotes = Array.isArray(accordionItems)
          ? accordionItems
              .map((item) => {
                if (!isRecord(item)) return '';
                const title = typeof item.title === 'string' ? item.title : '';
                const content = typeof item.content === 'string' ? item.content : '';
                return [title, content].filter(Boolean).join('\n');
              })
              .filter(Boolean)
              .join('\n\n')
          : '';

        return {
          ...widgetWithoutAccordion,
          type: 'day-notes',
          notes: typeof widget.notes === 'string' ? widget.notes : migratedNotes,
        };
      }

      return {
        ...widgetWithoutAccordion,
        notes: typeof widget.notes === 'string' ? widget.notes : '',
      };
    });

    return { ...day, widgets };
  };

  const template = isRecord(data.template) ? data.template : null;
  const dayOverrides = isRecord(data.dayOverrides) ? data.dayOverrides : null;

  return {
    ...data,
    ...(template
      ? {
          template: {
            ...template,
            days: Array.isArray(template.days) ? template.days.map(migrateDay) : template.days,
          },
        }
      : {}),
    ...(dayOverrides
      ? {
          dayOverrides: Object.fromEntries(
            Object.entries(dayOverrides).map(([key, day]) => [key, migrateDay(day)]),
          ),
        }
      : {}),
  };
}

/** Добавляет элемент в конец общего порядка, не создавая дубликатов. */
export function appendContentOrder(
  day: PlanDay,
  item: PlanContentOrderItem,
): PlanContentOrderItem[] {
  const contentOrder = day.contentOrder ?? [];
  const exists = contentOrder.some(
    (current) => current.type === item.type && current.id === item.id,
  );
  return exists ? contentOrder : [...contentOrder, item];
}

/** Восстанавливает порядок и добавляет элементы, которых в нём ещё нет. */
export function normalizePlanDay(day: PlanDay): PlanDay {
  const widgets = day.widgets ?? [];
  const validGroups = new Set(day.groups.map((group) => group.id));
  const standaloneTasks = day.tasks.filter((task) => task.groupId === null);
  const validTasks = new Set(standaloneTasks.map((task) => task.id));
  const validWidgets = new Set(widgets.map((widget) => widget.id));

  const contentOrder: PlanContentOrderItem[] = [];
  const seen = new Set<string>();

  for (const item of day.contentOrder ?? []) {
    if (item.type === 'group' && !validGroups.has(item.id)) continue;
    if (item.type === 'task' && !validTasks.has(item.id)) continue;
    if (item.type === 'widget' && !validWidgets.has(item.id)) continue;

    const key = `${item.type}:${item.id}`;
    if (seen.has(key)) continue;

    seen.add(key);
    contentOrder.push(item);
  }

  for (const group of day.groups) {
    const key = `group:${group.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      contentOrder.push({ type: 'group', id: group.id });
    }
  }

  for (const task of standaloneTasks) {
    const key = `task:${task.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      contentOrder.push({ type: 'task', id: task.id });
    }
  }

  for (const widget of widgets) {
    const key = `widget:${widget.id}`;
    if (!seen.has(key)) {
      seen.add(key);
      contentOrder.push({ type: 'widget', id: widget.id });
    }
  }

  return { ...day, widgets, contentOrder };
}

/** Безопасно разбирает один день; повреждённые записи пропускаются по отдельности. */
function parsePlanDay(data: unknown, fallbackDay: number): PlanDay | null {
  if (!isRecord(data)) return null;

  const dayNumber =
    typeof data.day === 'number' && Number.isInteger(data.day) && data.day > 0
      ? data.day
      : fallbackDay;

  const groups = Array.isArray(data.groups)
    ? data.groups.flatMap((item) => {
        const parsed = planGroupSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];

  const tasks = Array.isArray(data.tasks)
    ? data.tasks.flatMap((item) => {
        const parsed = planTaskSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];

  const widgets = Array.isArray(data.widgets)
    ? data.widgets.flatMap((item) => {
        const parsed = planWidgetSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];

  const contentOrder = Array.isArray(data.contentOrder)
    ? data.contentOrder.flatMap((item) => {
        const parsed = planContentOrderItemSchema.safeParse(item);
        return parsed.success ? [parsed.data] : [];
      })
    : [];

  return normalizePlanDay({ day: dayNumber, groups, tasks, widgets, contentOrder });
}

/**
 * Нормализует данные при миграции и импорте.
 * ensureDays=true добавляет недостающие дни до 30 только при миграции LocalStorage.
 */
export function normalizePlanData(data: unknown, ensureDays = false): UserPlanData {
  const migratedData = migrateLegacyWidgetData(data);
  const basePlan = createInitialPlan();

  if (!isRecord(migratedData)) return basePlan;

  const rawTemplate = isRecord(migratedData.template) ? migratedData.template : {};
  const rawDays = Array.isArray(rawTemplate.days) ? rawTemplate.days : [];
  const daysByNumber = new Map<number, PlanDay>();

  rawDays.forEach((rawDay, index) => {
    const day = parsePlanDay(rawDay, index + 1);
    if (day) daysByNumber.set(day.day, day);
  });

  if (ensureDays) {
    for (let dayNumber = 1; dayNumber <= PLAN_DAYS_COUNT; dayNumber += 1) {
      if (!daysByNumber.has(dayNumber)) {
        daysByNumber.set(dayNumber, createStarterDay(dayNumber));
      }
    }
  }

  const days =
    daysByNumber.size > 0
      ? [...daysByNumber.values()].sort((a, b) => a.day - b.day)
      : basePlan.template.days;

  const rawOverrides = isRecord(migratedData.dayOverrides) ? migratedData.dayOverrides : {};
  const dayOverrides: Record<string, PlanDay> = {};

  for (const [key, rawDay] of Object.entries(rawOverrides)) {
    const dayNumber = Number(key);
    if (!Number.isInteger(dayNumber) || dayNumber <= 0 || !isRecord(rawDay)) continue;

    const day = parsePlanDay({ ...rawDay, day: dayNumber }, dayNumber);
    if (day) dayOverrides[key] = day;
  }

  return {
    schemaVersion: typeof migratedData.schemaVersion === 'number' ? migratedData.schemaVersion : 1,
    calendarStartDate:
      typeof migratedData.calendarStartDate === 'string'
        ? migratedData.calendarStartDate
        : undefined,
    template: {
      id: typeof rawTemplate.id === 'string' ? rawTemplate.id : basePlan.template.id,
      title:
        typeof rawTemplate.title === 'string' && rawTemplate.title.trim()
          ? rawTemplate.title.trim()
          : basePlan.template.title,
      description:
        typeof rawTemplate.description === 'string'
          ? rawTemplate.description
          : basePlan.template.description,
      days,
    },
    dayOverrides,
  };
}

export function createInitialPlan(): UserPlanData {
  return {
    schemaVersion: 1,
    template: {
      id: 'user-plan',
      title: 'Мои документы',
      description: 'Карточки и материалы по дням',
      days: Array.from({ length: PLAN_DAYS_COUNT }, (_, index) => createStarterDay(index + 1)),
    },
    dayOverrides: {},
  };
}

export function getDay(state: UserPlanData, dayNumber: number): PlanDay | undefined {
  return (
    state.dayOverrides[String(dayNumber)] ??
    state.template.days.find((item) => item.day === dayNumber)
  );
}

export function updateOneDay(
  state: UserPlanData,
  dayNumber: number,
  updater: (day: PlanDay) => PlanDay,
): Partial<UserPlanData> {
  const currentDay = getDay(state, dayNumber);
  if (!currentDay) return {};

  return {
    dayOverrides: {
      ...state.dayOverrides,
      [String(dayNumber)]: normalizePlanDay(updater(normalizePlanDay(currentDay))),
    },
  };
}

export function updateAllDays(
  state: UserPlanData,
  updater: (day: PlanDay) => PlanDay,
  fromDay = 1,
  toDay = Number.MAX_SAFE_INTEGER,
): Partial<UserPlanData> {
  return {
    template: {
      ...state.template,
      days: state.template.days.map((day) =>
        day.day >= fromDay && day.day <= toDay
          ? normalizePlanDay(updater(normalizePlanDay(day)))
          : day,
      ),
    },
    dayOverrides: Object.fromEntries(
      Object.entries(state.dayOverrides).map(([key, day]) => [
        key,
        day.day >= fromDay && day.day <= toDay
          ? normalizePlanDay(updater(normalizePlanDay(day)))
          : day,
      ]),
    ),
  };
}

export function getCalendarStartDate(state: UserPlanData) {
  return state.calendarStartDate ?? `${todayISO().slice(0, 4)}-01-01`;
}

export function getTodayPlanDay(state: UserPlanData) {
  if (!state.calendarStartDate) return 1;
  return Math.max(1, diffDays(getCalendarStartDate(state), todayISO()) + 1);
}

export function getEndOfCurrentYearPlanDay(state: UserPlanData) {
  const today = todayISO();
  return diffDays(getCalendarStartDate(state), `${today.slice(0, 4)}-12-31`) + 1;
}

function emptyDay(day: number): PlanDay {
  return { day, groups: [], tasks: [], widgets: [], contentOrder: [] };
}

function cloneDay(source: PlanDay, day: number): PlanDay {
  const taskIds = new Map<string, string>();
  const tasks = source.tasks.map((task) => {
    const originId = getTaskSeriesId(task);
    const id = `${originId}-day-${day}`;
    taskIds.set(task.id, id);
    return { ...task, id, originId };
  });
  const widgetIds = new Map<string, string>();
  const widgets = source.widgets.map((widget) => {
    const seriesId = getWidgetSeriesId(widget);
    const id = `${seriesId}-day-${day}`;
    widgetIds.set(widget.id, id);
    return { ...widget, id, seriesId };
  });
  const contentOrder = (source.contentOrder ?? []).map((item) => {
    if (item.type === 'task') return { ...item, id: taskIds.get(item.id) ?? item.id };
    if (item.type === 'widget') return { ...item, id: widgetIds.get(item.id) ?? item.id };
    return item;
  });
  return normalizePlanDay({ ...source, day, tasks, widgets, contentOrder });
}

function endOfYear(date: string) {
  return `${date.slice(0, 4)}-12-31`;
}

/** Привязывает старые порядковые дни к датам и продлевает календарь до конца года. */
export function ensureCalendarPlan(state: UserPlanData, activityStartDate: string): UserPlanData {
  const today = todayISO();
  const currentYearStart = `${today.slice(0, 4)}-01-01`;
  const safeActivityStartDate =
    /^\d{4}-\d{2}-\d{2}$/.test(activityStartDate) && activityStartDate <= today
      ? activityStartDate
      : today;
  const savedCalendarStartDate = state.calendarStartDate;
  const calendarStartDate =
    savedCalendarStartDate &&
    /^\d{4}-\d{2}-\d{2}$/.test(savedCalendarStartDate) &&
    savedCalendarStartDate <= today
      ? savedCalendarStartDate
      : savedCalendarStartDate
        ? currentYearStart
        : `${safeActivityStartDate.slice(0, 4)}-01-01`;
  const offset = savedCalendarStartDate ? 0 : diffDays(calendarStartDate, safeActivityStartDate);
  const requiredLastDay = diffDays(calendarStartDate, endOfYear(today)) + 1;
  const templateDays = new Map<number, PlanDay>();

  for (const source of state.template.days) {
    const day = source.day + offset;
    if (day < 1 || day > requiredLastDay) continue;
    templateDays.set(day, {
      ...source,
      day,
      tasks: source.tasks.map((task) => ({
        ...task,
        createdAt: task.createdAt ?? safeActivityStartDate,
      })),
    });
  }

  const migratedOverrides: Record<string, PlanDay> = {};
  for (const source of Object.values(state.dayOverrides)) {
    const day = source.day + offset;
    if (day < 1 || day > requiredLastDay) continue;
    migratedOverrides[String(day)] = {
      ...source,
      day,
      tasks: source.tasks.map((task) => ({
        ...task,
        createdAt: task.createdAt ?? safeActivityStartDate,
      })),
    };
  }

  const existingLastDay = Math.max(0, ...templateDays.keys());
  const lastDay = requiredLastDay;
  const blueprint = templateDays.get(existingLastDay);

  for (let day = 1; day <= lastDay; day += 1) {
    if (templateDays.has(day)) continue;
    templateDays.set(
      day,
      blueprint && day > existingLastDay ? cloneDay(blueprint, day) : emptyDay(day),
    );
  }

  return {
    ...state,
    schemaVersion: CALENDAR_SCHEMA_VERSION,
    calendarStartDate,
    template: {
      ...state.template,
      days: [...templateDays.values()].sort((first, second) => first.day - second.day),
    },
    dayOverrides: migratedOverrides,
  };
}

export function countGroupTasks(day: PlanDay, groupId: string): number {
  return day.tasks.filter((task) => task.groupId === groupId).length;
}

export function createTask(
  originId: string,
  dayNumber: number,
  groupId: string | null,
  input: TaskInput,
): PlanTask {
  return {
    id: `${originId}-day-${dayNumber}`,
    originId,
    title: input.title.trim(),
    durationMin: input.durationMin ?? 5,
    target: input.target,
    xp: input.xp ?? 5,
    required: input.required ?? true,
    groupId,
    files: input.files ?? [],
    createdAt: todayISO(),
    ...(input.scheduledTime ? { scheduledTime: input.scheduledTime } : {}),
  };
}

export type { PlanGroup };
