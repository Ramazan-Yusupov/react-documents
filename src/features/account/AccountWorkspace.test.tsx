// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { useProgressStore } from '@/entities/progress';
import { snapshot } from '@/features/backup';
import { AccountWorkspace } from './AccountWorkspace';

const db = vi.hoisted(() => {
  let row: Record<string, unknown> | null = null;
  const query = {
    eq: () => query,
    select: () => query,
    maybeSingle: vi.fn(
      async (): Promise<{
        data: Record<string, unknown> | null;
        error: { message: string } | null;
      }> => ({ data: row, error: null }),
    ),
    single: async () => ({ data: row, error: null }),
    insert: (values: Record<string, unknown>) => {
      row = values;
      return query;
    },
    update: (values: Record<string, unknown>) => {
      row = { ...row, ...values };
      return query;
    },
  };
  return {
    from: () => query,
    rpc: async () => ({ data: true, error: null }),
  };
});
vi.mock('@/shared/config/supabase', () => ({ supabase: db }));
vi.mock('./useAccount', () => ({ useAccount: () => ({ id: 'account-a' }) }));
afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

it('показывает загрузку при повторе и игнорирует ответ после выхода', async () => {
  const payload = snapshot();
  const cloud = {
    ...payload,
    progress: { ...payload.progress, completed: { 'cloud-only': true } },
  };
  const query = db.from();
  let finish!: () => void;
  query.maybeSingle
    .mockResolvedValueOnce({ data: null, error: { message: 'Нет сети' } })
    .mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          finish = () => resolve({ data: { revision: 'remote', payload: cloud }, error: null });
        }),
    );
  const view = render(<AccountWorkspace>План</AccountWorkspace>);
  fireEvent.click(await screen.findByRole('button', { name: 'Повторить' }));
  expect(screen.getByRole('status').textContent).toContain('Загрузка плана');
  await waitFor(() => expect(finish).toBeTypeOf('function'));
  view.unmount();
  await act(async () => finish());
  expect(useProgressStore.getState().completed).toEqual(payload.progress.completed);
});

it('сохраняет отметку в аккаунте и восстанавливает её при следующем входе отдельно от гостя', async () => {
  const view = () => (
    <AccountWorkspace>
      <button onClick={() => useProgressStore.getState().toggleTask('task-a')}>Отметить</button>
    </AccountWorkspace>
  );
  const first = render(view());
  fireEvent.click(await screen.findByText('Отметить'));
  await waitFor(() => expect(sessionStorage.getItem('planer-pending-v1:account-a')).toBeNull());
  first.unmount();
  expect(useProgressStore.getState().completed['task-a']).toBeUndefined();
  render(view());
  await screen.findByText('Отметить');
  expect(useProgressStore.getState().completed['task-a']).toBeTruthy();
});

it('не перезаписывает облачную копию очередью от другой ревизии', async () => {
  const cloud = snapshot();
  cloud.progress.completed = { 'cloud-task': '2026-12-05T20:00:00.000Z' };
  const stale = snapshot();
  stale.progress.completed = { 'stale-local-task': '2026-12-05T21:00:00.000Z' };
  db.from().insert({ revision: 'cloud-revision', payload: cloud });
  sessionStorage.setItem(
    'planer-pending-v1:account-a',
    JSON.stringify([{ base: 'old-revision', revision: 'local-revision', payload: stale }]),
  );

  render(<AccountWorkspace>План</AccountWorkspace>);
  await screen.findByText('План');

  expect(useProgressStore.getState().completed['cloud-task']).toBeTruthy();
  expect(useProgressStore.getState().completed['stale-local-task']).toBeUndefined();
  expect(sessionStorage.getItem('planer-pending-v1:account-a')).toBeNull();
});

it('повторяет свежее незавершённое изменение после обновления страницы', async () => {
  const cloud = snapshot();
  cloud.progress.completed = { 'cloud-task': '2026-12-05T20:00:00.000Z' };
  const pending = snapshot();
  pending.progress.completed = { 'recent-local-task': '2026-12-05T21:00:00.000Z' };
  db.from().insert({ revision: 'cloud-revision', payload: cloud });
  sessionStorage.setItem(
    'planer-pending-v1:account-a',
    JSON.stringify([
      {
        base: 'old-revision',
        revision: 'local-revision',
        payload: pending,
        queuedAt: Date.now(),
      },
    ]),
  );

  render(<AccountWorkspace>План</AccountWorkspace>);
  await screen.findByText('План');
  await waitFor(() => expect(sessionStorage.getItem('planer-pending-v1:account-a')).toBeNull());

  expect(useProgressStore.getState().completed['recent-local-task']).toBeTruthy();
});
