// @vitest-environment jsdom

import { createInitialProgress, useProgressStore } from '@/entities/progress';
import { usePlanStore } from '@/entities/plan';
import { formatShortDate, todayISO } from '@/shared/lib';
import { restore, snapshot, validateBackup } from '@/features/backup';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { TodayPage } from './TodayPage';
import { useCollapsedGroups } from '@/widgets/day-board';

const renderDay1 = () =>
  render(
    <MemoryRouter initialEntries={['/?day=1']}>
      <TodayPage />
    </MemoryRouter>,
  );

beforeEach(() => {
  usePlanStore.getState().reset();
  useProgressStore.setState({ ...createInitialProgress(), startDate: todayISO() });
  useCollapsedGroups.setState({ collapsed: {} });
});

afterEach(cleanup);

describe('страница материалов', () => {
  it('показывает первый день и стартовый материал', () => {
    renderDay1();
    expect(screen.getAllByText('Первый материал').length).toBeGreaterThan(0);
    expect(screen.getByText('Проверено материалов')).toBeTruthy();
  });

  it('не падает на старом материале без списка файлов', () => {
    const template = usePlanStore.getState().template;
    usePlanStore.setState({
      template: {
        ...template,
        days: template.days.map((day) =>
          day.day === 1
            ? {
                ...day,
                tasks: day.tasks.map((task) => ({ ...task, files: undefined }) as never),
              }
            : day,
        ),
      },
    });

    renderDay1();
    expect(screen.getByText('Файлы не прикреплены')).toBeTruthy();
  });

  it('checkbox сохраняет статус проверки материала', () => {
    renderDay1();
    fireEvent.click(screen.getByRole('checkbox', { name: /Первый материал/ }));
    expect(Object.keys(useProgressStore.getState().completed)).toHaveLength(1);
    expect(
      screen.getByRole('checkbox', { name: /Первый материал/ }).getAttribute('aria-checked'),
    ).toBe('true');
    expect(screen.getByText('1 из 1')).toBeTruthy();
  });

  it('создаёт отдельный материал без полей XP и таймера', () => {
    renderDay1();
    fireEvent.click(
      screen.getByRole('button', { name: 'Добавить карточку, заметку или материал' }),
    );
    fireEvent.click(screen.getByRole('button', { name: 'Создать материал' }));
    fireEvent.change(screen.getByRole('textbox', { name: 'Название материала' }), {
      target: { value: 'Документы по участку №12' },
    });
    expect(screen.queryByRole('button', { name: 'Во всех днях' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Создать материал' }));
    expect(screen.getAllByText('Документы по участку №12').length).toBeGreaterThan(0);
    expect(screen.getByText(`· ${formatShortDate(todayISO())}`)).toBeTruthy();
    expect(screen.queryByText(/XP/)).toBeNull();
  });

  it('сохраняет статусы проверки в резервной копии', () => {
    renderDay1();
    fireEvent.click(screen.getByRole('checkbox', { name: /Первый материал/ }));
    const backup = JSON.parse(JSON.stringify(snapshot()));
    expect(validateBackup(backup)).toBe(true);
    act(() => useProgressStore.getState().reset());
    expect(useProgressStore.getState().completed).toEqual({});
    act(() => restore(backup));
    expect(Object.keys(useProgressStore.getState().completed)).toHaveLength(1);
  });

  it('сохраняет заметку при закрытии страницы', () => {
    usePlanStore.getState().addWidget(1, 'day-notes', 'day');
    const page = renderDay1();
    fireEvent.click(screen.getByRole('button', { name: 'Редактировать заметки дня' }));
    fireEvent.change(screen.getByLabelText('Текст заметки'), {
      target: { value: 'Важная запись' },
    });
    page.unmount();
    renderDay1();
    expect(screen.getByText('Важная запись', { selector: 'p' })).toBeTruthy();
  });

  it('показывает пустое состояние для дня без содержимого', () => {
    const template = usePlanStore.getState().template;
    usePlanStore.setState({
      template: {
        ...template,
        days: template.days.map((day, index) =>
          index === 0
            ? { ...day, groups: [], tasks: [], widgets: [], contentOrder: [] }
            : day,
        ),
      },
    });

    renderDay1();
    expect(screen.getByText('Пусто')).toBeTruthy();
    expect(screen.getByText('В этом дне пока нет карточек, материалов и виджетов.')).toBeTruthy();
  });

  it('позволяет свернуть и развернуть виджет', () => {
    usePlanStore.getState().addWidget(1, 'day-notes', 'day');
    renderDay1();

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть виджет Заметки дня' }));
    expect(screen.queryByText(/Пока нет заметок/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Развернуть виджет Заметки дня' }));
    expect(screen.getByText(/Пока нет заметок/)).toBeTruthy();
  });

  it('сворачивает и разворачивает карточки вместе с виджетами', () => {
    usePlanStore.getState().addWidget(1, 'day-notes', 'day');
    renderDay1();

    fireEvent.click(screen.getByRole('button', { name: 'Свернуть все' }));
    expect(screen.queryByText('Первый материал')).toBeNull();
    expect(screen.queryByText(/Пока нет заметок/)).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Развернуть все' }));
    expect(screen.getByText('Первый материал')).toBeTruthy();
    expect(screen.getByText(/Пока нет заметок/)).toBeTruthy();
  });

  it('находит материал с цифровым названием вместе с календарной датой', () => {
    const template = usePlanStore.getState().template;
    usePlanStore.setState({
      template: {
        ...template,
        days: template.days.map((day, index) =>
          index === 0
            ? {
                ...day,
                tasks: day.tasks.map((task, taskIndex) =>
                  taskIndex === 0 ? { ...task, title: '6' } : task,
                ),
              }
            : day,
        ),
      },
    });

    renderDay1();
    const search = screen.getByRole('textbox', { name: 'Поиск по всем дням' });
    fireEvent.focus(search);
    fireEvent.change(search, { target: { value: '6' } });

    expect(screen.getByRole('link', { name: '6' })).toBeTruthy();
  });

  it('позволяет свернуть карточку после временного раскрытия из поиска', () => {
    const firstDay = usePlanStore.getState().template.days[0]!;
    const group = firstDay.groups[0]!;
    const task = firstDay.tasks.find((item) => item.groupId === group.id)!;
    useCollapsedGroups.setState({ collapsed: { [`1:${group.id}`]: true } });

    render(
      <MemoryRouter initialEntries={[`/?day=1&highlight=task:${task.id}`]}>
        <TodayPage />
      </MemoryRouter>,
    );

    expect(screen.getByText(task.title)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: `Свернуть карточку ${group.title}` }));
    expect(screen.queryByText(task.title)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: `Развернуть карточку ${group.title}` }));
    expect(screen.getByText(task.title)).toBeTruthy();
  });
});
