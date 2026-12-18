import { afterEach, describe, expect, it } from 'vitest';

import { createInitialPlan, normalizePlanData, usePlanStore } from './planStore';
import { getTaskSeriesId } from './planStore.helpers';
import { diffDays, todayISO } from '@/shared/lib';

afterEach(() => {
  usePlanStore.getState().reset();
  usePlanStore.setState({ calendarStartDate: undefined });
});

describe('модель пользовательского плана', () => {
  it('распознаёт серию старой карточки по идентификатору дня', () => {
    expect(getTaskSeriesId({ id: 'legacy-card-day-14' })).toBe('legacy-card');
    expect(getTaskSeriesId({ id: 'copy', originId: 'legacy-card-day-14' })).toBe('legacy-card');
  });

  it('удаляет во всех будущих днях экземпляры старой карточки без корректного originId', () => {
    const today = todayISO();
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const currentDay = diffDays(yearStart, today) + 1;

    usePlanStore.getState().ensureCalendar(today);
    usePlanStore.setState((state) => ({
      template: {
        ...state.template,
        days: state.template.days.map((day) =>
          day.day === currentDay || day.day === currentDay + 1
            ? {
                ...day,
                tasks: [
                  {
                    id: `legacy-card-day-${day.day}`,
                    originId: `legacy-card-day-${day.day}`,
                    title: 'Старая карточка',
                    durationMin: 5,
                    xp: 5,
                    required: true,
                    groupId: null,
                    files: [],
                  },
                ],
                contentOrder: [{ type: 'task' as const, id: `legacy-card-day-${day.day}` }],
              }
            : day,
        ),
      },
    }));

    usePlanStore.getState().deleteTask(currentDay, `legacy-card-day-${currentDay}`, 'all');

    const state = usePlanStore.getState();
    expect(state.template.days[currentDay - 1]?.tasks).toHaveLength(0);
    expect(state.template.days[currentDay]?.tasks).toHaveLength(0);
    expect(
      state.template.days[currentDay - 1]?.contentOrder?.some((item) => item.type === 'task'),
    ).toBe(false);
    expect(
      state.template.days[currentDay]?.contentOrder?.some((item) => item.type === 'task'),
    ).toBe(false);
  });

  it('создаёт начальный план на 30 дней', () => {
    const plan = createInitialPlan();

    expect(plan.template.days).toHaveLength(30);
    expect(plan.template.days[0]?.day).toBe(1);
    expect(plan.template.days[29]?.day).toBe(30);
  });

  it('создаёт стартовую карточку и задачу', () => {
    const plan = createInitialPlan();
    const firstDay = plan.template.days[0];

    expect(firstDay?.groups).toHaveLength(1);
    expect(firstDay?.groups[0]?.title).toBe('Основные материалы');

    expect(firstDay?.tasks).toHaveLength(1);
    expect(firstDay?.tasks[0]?.title).toBe('Первый материал');
    expect(firstDay?.tasks[0]?.durationMin).toBe(5);
    expect(firstDay?.tasks[0]?.xp).toBe(5);
  });

  it('расширяет старый план до 30 дней без потери существующих данных', () => {
    const oldPlan = {
      schemaVersion: 1,
      template: {
        id: 'user-plan',
        title: 'Мой план',
        description: 'Описание',
        days: [
          {
            day: 1,
            groups: [
              {
                id: 'custom-group',
                title: 'Работа',
              },
            ],
            tasks: [
              {
                id: 'custom-task',
                originId: 'custom-task',
                title: 'Моя задача',
                durationMin: 30,
                xp: 20,
                required: true,
                groupId: 'custom-group',
              },
            ],
            widgets: [],
          },
        ],
      },
      dayOverrides: {},
    };

    const migrated = normalizePlanData(oldPlan, true);

    expect(migrated.template.days).toHaveLength(30);
    expect(migrated.template.days[0]?.groups[0]?.title).toBe('Работа');
    expect(migrated.template.days[0]?.tasks[0]?.title).toBe('Моя задача');
    expect(migrated.template.days[0]?.tasks[0]?.xp).toBe(20);
    expect(migrated.template.days[29]?.day).toBe(30);
  });

  it('сохраняет переопределения отдельных дней', () => {
    const plan = createInitialPlan();

    const customizedDay = {
      ...plan.template.days[4]!,
      groups: [
        {
          id: 'custom-day-group',
          title: 'Особенный день',
        },
      ],
      tasks: [],
    };

    const migrated = normalizePlanData(
      {
        ...plan,
        dayOverrides: {
          '5': customizedDay,
        },
      },
      true,
    );

    expect(migrated.dayOverrides['5']?.groups[0]?.title).toBe('Особенный день');
    expect(migrated.template.days).toHaveLength(30);
  });

  it('не теряет валидные задачи из-за одной повреждённой записи', () => {
    const plan = createInitialPlan();

    const migrated = normalizePlanData({
      ...plan,
      template: {
        ...plan.template,
        days: [
          {
            day: 1,
            groups: [
              {
                id: 'group-1',
                title: 'Работа',
              },
            ],
            tasks: [
              {
                id: 'valid-task',
                originId: 'valid-task',
                title: 'Валидная задача',
                durationMin: 10,
                xp: 5,
                required: true,
                groupId: 'group-1',
              },
              {
                id: 'broken-task',
                title: '',
                durationMin: -1,
                xp: 5,
                required: true,
                groupId: 'group-1',
              },
            ],
            widgets: [],
          },
        ],
      },
    });

    expect(migrated.template.days[0]?.tasks).toHaveLength(1);
    expect(migrated.template.days[0]?.tasks[0]?.title).toBe('Валидная задача');
  });

  it('восстанавливает отсутствующие поля дня', () => {
    const migrated = normalizePlanData({
      schemaVersion: 1,
      template: {
        id: 'user-plan',
        title: 'Мой план',
        description: '',
        days: [
          {
            day: 1,
          },
        ],
      },
      dayOverrides: {},
    });

    expect(migrated.template.days[0]).toMatchObject({
      day: 1,
      groups: [],
      tasks: [],
      widgets: [],
      contentOrder: [],
    });
  });

  it('не расширяет импортируемый план до 30 дней автоматически', () => {
    const migrated = normalizePlanData({
      schemaVersion: 1,
      template: {
        id: 'user-plan',
        title: 'Короткий план',
        description: '',
        days: [
          {
            day: 1,
            groups: [],
            tasks: [],
            widgets: [],
          },
          {
            day: 2,
            groups: [],
            tasks: [],
            widgets: [],
          },
        ],
      },
      dayOverrides: {},
    });

    expect(migrated.template.days).toHaveLength(2);
  });

  it('переносит содержимое старого Accordion в заметки', () => {
    const migrated = normalizePlanData({
      schemaVersion: 1,
      template: {
        id: 'user-plan',
        title: 'Мой план',
        description: '',
        days: [
          {
            day: 1,
            groups: [],
            tasks: [],
            widgets: [
              {
                id: 'old-accordion',
                type: 'accordion',
                enabled: true,
                accordionItems: [
                  {
                    title: 'Раздел 1',
                    content: 'Содержимое раздела',
                  },
                ],
              },
            ],
          },
        ],
      },
      dayOverrides: {},
    });

    expect(migrated.template.days[0]?.widgets[0]).toMatchObject({
      id: 'old-accordion',
      type: 'day-notes',
      enabled: true,
      notes: 'Раздел 1\nСодержимое раздела',
    });
  });

  it('создаёт отдельные экземпляры виджета при добавлении во все дни', () => {
    usePlanStore.getState().reset();

    usePlanStore.getState().addWidget(1, 'day-notes', 'all');

    const state = usePlanStore.getState();
    const firstDayWidget = state.template.days[0]?.widgets[0];
    const secondDayWidget = state.template.days[1]?.widgets[0];

    expect(firstDayWidget).toBeDefined();
    expect(secondDayWidget).toBeDefined();

    expect(firstDayWidget?.id).not.toBe(secondDayWidget?.id);
    expect(firstDayWidget?.seriesId).toBe(secondDayWidget?.seriesId);
  });

  it('сохраняет заметки экземпляров независимо друг от друга', () => {
    usePlanStore.getState().reset();

    usePlanStore.getState().addWidget(1, 'day-notes', 'all');

    const firstDayWidget = usePlanStore.getState().template.days[0]?.widgets[0];
    const secondDayWidget = usePlanStore.getState().template.days[1]?.widgets[0];

    expect(firstDayWidget).toBeDefined();
    expect(secondDayWidget).toBeDefined();

    if (!firstDayWidget || !secondDayWidget) return;

    usePlanStore.getState().updateWidgetNotes(1, firstDayWidget.id, 'Заметка первого дня');

    const state = usePlanStore.getState();
    const updatedFirstDayWidget = state.dayOverrides['1']?.widgets.find(
      (widget) => widget.id === firstDayWidget.id,
    );
    const unchangedSecondDayWidget = state.template.days[1]?.widgets.find(
      (widget) => widget.id === secondDayWidget.id,
    );

    expect(updatedFirstDayWidget?.notes).toBe('Заметка первого дня');
    expect(unchangedSecondDayWidget?.notes).toBe('');
  });

  it('удаляет только экземпляр выбранного дня при scope day', () => {
    usePlanStore.getState().reset();

    usePlanStore.getState().addWidget(1, 'day-notes', 'all');

    const firstDayWidget = usePlanStore.getState().template.days[0]?.widgets[0];
    const secondDayWidget = usePlanStore.getState().template.days[1]?.widgets[0];

    expect(firstDayWidget).toBeDefined();
    expect(secondDayWidget).toBeDefined();

    if (!firstDayWidget || !secondDayWidget) return;

    usePlanStore.getState().deleteWidget(1, firstDayWidget.id, 'day');

    const state = usePlanStore.getState();

    expect(state.dayOverrides['1']?.widgets).toHaveLength(0);
    expect(state.template.days[1]?.widgets).toHaveLength(1);
    expect(state.template.days[1]?.widgets[0]?.id).toBe(secondDayWidget.id);
  });

  it('удаляет все экземпляры одной серии при scope all', () => {
    usePlanStore.getState().reset();

    usePlanStore.getState().addWidget(1, 'day-notes', 'all');

    const firstDayWidget = usePlanStore.getState().template.days[0]?.widgets[0];

    expect(firstDayWidget).toBeDefined();

    if (!firstDayWidget) return;

    usePlanStore.getState().deleteWidget(1, firstDayWidget.id, 'all');

    const state = usePlanStore.getState();

    expect(state.template.days.every((day) => day.widgets.length === 0)).toBe(true);
    expect(Object.keys(state.dayOverrides)).toHaveLength(0);
  });

  it('привязывает существующие дни к реальному календарю без потери материалов', () => {
    const today = todayISO();
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const currentDay = diffDays(yearStart, today) + 1;

    usePlanStore.getState().ensureCalendar(today);
    const state = usePlanStore.getState();

    expect(state.calendarStartDate).toBe(yearStart);
    expect(state.template.days[currentDay - 1]?.tasks[0]?.title).toBe('Первый материал');
    expect(state.template.days[currentDay - 1]?.tasks[0]?.createdAt).toBe(today);
    if (currentDay > 1) expect(state.template.days[currentDay - 2]?.tasks).toHaveLength(0);
    expect(state.template.days.at(-1)?.day).toBeGreaterThanOrEqual(
      diffDays(yearStart, `${today.slice(0, 4)}-12-31`) + 1,
    );
  });

  it('массовое создание не изменяет прошлые календарные даты', () => {
    const today = todayISO();
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const currentDay = diffDays(yearStart, today) + 1;
    usePlanStore.getState().ensureCalendar(today);

    usePlanStore.getState().addGroup(currentDay, 'Будущая карточка', 'all');
    const state = usePlanStore.getState();
    const previousDay = state.template.days[currentDay - 2];
    const todayPlan = state.template.days[currentDay - 1];
    const lastDay = state.template.days.at(-1);

    if (previousDay) {
      expect(previousDay.groups.some((group) => group.title === 'Будущая карточка')).toBe(false);
    }
    expect(todayPlan?.groups.some((group) => group.title === 'Будущая карточка')).toBe(true);
    expect(lastDay?.groups.some((group) => group.title === 'Будущая карточка')).toBe(true);
  });

  it('удаляет ошибочно созданные годы будущего и возвращает календарь к текущему году', () => {
    const today = todayISO();
    const yearStart = `${today.slice(0, 4)}-01-01`;
    const lastDayOfYear = diffDays(yearStart, `${today.slice(0, 4)}-12-31`) + 1;
    const initialDay = usePlanStore.getState().template.days[0]!;
    const distantDay = { ...initialDay, day: lastDayOfYear + 2_500 };

    usePlanStore.setState((state) => ({
      calendarStartDate: '2033-01-01',
      template: { ...state.template, days: [...state.template.days, distantDay] },
      dayOverrides: { [String(distantDay.day)]: distantDay },
    }));

    usePlanStore.getState().ensureCalendar(today);
    const state = usePlanStore.getState();

    expect(state.calendarStartDate).toBe(yearStart);
    expect(state.template.days.at(-1)?.day).toBe(lastDayOfYear);
    expect(state.template.days.every((day) => day.day <= lastDayOfYear)).toBe(true);
    expect(Object.keys(state.dayOverrides)).toHaveLength(0);
  });
});
