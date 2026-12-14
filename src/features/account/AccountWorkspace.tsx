import { useEffect, useState, type ReactNode } from 'react';
import { supabase } from '@/shared/config/supabase';
import { Button } from '@/shared/ui';
import { usePlanStore } from '@/entities/plan';
import { useProgressStore } from '@/entities/progress';
import { useSettingsStore } from '@/entities/settings';
import { useMicroBreakStore } from '@/entities/micro-breaks';
import { snapshot, restore, validateBackup } from '@/features/backup';
import { useAccount } from './useAccount';
import { AccountSavingContext } from './AccountSavingContext';
import { syncPlanMaterialFiles } from '@/features/material-files';

const stores = [usePlanStore, useProgressStore, useSettingsStore, useMicroBreakStore] as const;
type Snapshot = ReturnType<typeof snapshot>;
type Write = {
  base: string | null;
  revision: string;
  payload: Snapshot;
  retries?: number;
  queuedAt?: number;
};
const memoryOnly = { getItem: () => null, setItem: () => {}, removeItem: () => {} };

function SignedInWorkspace({ id, children }: { id: string; children: ReactNode }) {
  const [state, setState] = useState<'loading' | 'ready' | 'error'>('loading');
  const [message, setMessage] = useState('');
  const [retry, setRetry] = useState(0);
  const key = 'planer-pending-v1:' + id;

  function retryLoad() {
    setState('loading');
    setRetry((attempt) => attempt + 1);
  }

  useEffect(() => {
    const client = supabase!;
    const guest = snapshot();
    let active = true;
    let writing = false;
    let applyingRemote = false;
    let revision: string | null = null;
    let queue: Write[] = [];
    const unsub: (() => void)[] = [];
    // Account data must never be persisted under the anonymous workspace keys.
    const resume = stores.map((store) => {
      const storage = store.persist.getOptions().storage;
      store.persist.setOptions({ storage: memoryOnly });
      return () => store.persist.setOptions({ storage });
    });
    const table = () => client.from('account_plans');
    function persistQueue() {
      if (queue.length) sessionStorage.setItem(key, JSON.stringify(queue));
      else sessionStorage.removeItem(key);
    }
    function fail(e: unknown) {
      if (!active) return;
      setMessage(
        e instanceof Error ? e.message : 'Проверь подключение и наличие таблицы account_plans.',
      );
      setState('error');
    }
    async function flush() {
      if (writing) return;
      writing = true;
      try {
        while (active && queue.length) {
          const first = queue[0]!;
          const row = { revision: first.revision, payload: first.payload };
          const result = first.base
            ? await table()
                .update(row)
                .eq('user_id', id)
                .eq('revision', first.base)
                .select('revision')
                .maybeSingle()
            : await table()
                .insert({ ...row, user_id: id })
                .select('revision')
                .single();
          if (!active) return;
          if (result.error?.code === '23505' || (!result.error && !result.data)) {
            // Другая вкладка успела записать план между чтением и сохранением.
            // Не отбрасываем локальное действие (особенно удаление): получаем
            // актуальную серверную ревизию и повторяем эту же запись поверх неё.
            const latest = await table().select('revision').eq('user_id', id).maybeSingle();
            if (latest.error) throw new Error(latest.error.message);
            if (latest.data?.revision === first.revision) {
              revision = first.revision;
              queue.shift();
              persistQueue();
              continue;
            }
            const retries = (first.retries ?? 0) + 1;
            if (retries > 3)
              throw new Error(
                'План одновременно изменяется в другой вкладке. Закройте лишние вкладки и повторите действие.',
              );
            first.base = latest.data?.revision ?? null;
            first.retries = retries;
            revision = first.base;
            persistQueue();
            continue;
          }
          if (result.error) throw new Error(result.error.message);
          revision = first.revision;
          queue.shift();
          persistQueue();
        }
        if (active) setMessage('');
      } catch (e) {
        fail(e);
      } finally {
        writing = false;
      }
    }
    function enqueue() {
      if (applyingRemote) return;
      const entry = {
        base: queue[0]?.revision ?? revision,
        revision: crypto.randomUUID(),
        payload: snapshot(),
        queuedAt: Date.now(),
      };
      if (queue.length > 1) queue[1] = entry;
      else queue.push(entry);
      try {
        persistQueue();
      } catch (e) {
        fail(e);
        return;
      }
      setMessage('Сохранение…');
      void flush();
    }
    function applyRemote(payload: unknown, nextRevision: string | null) {
      if (!payload || nextRevision === revision || writing || queue.length) return;
      if (!validateBackup(payload) || payload.version !== 2 || !payload.microBreaks) return;
      applyingRemote = true;
      try {
        restore(payload);
        revision = nextRevision;
        setMessage('');
      } finally {
        applyingRemote = false;
      }
    }
    async function refreshFromServer() {
      if (!active || writing || queue.length) return;
      const { data, error } = await table()
        .select('revision,payload')
        .eq('user_id', id)
        .maybeSingle();
      if (!active || error) return;
      applyRemote(data?.payload, data?.revision ?? null);
    }
    function ready() {
      stores.forEach((store) => unsub.push(store.subscribe(enqueue)));
      const refreshWhenVisible = () => {
        if (document.visibilityState === 'visible') void refreshFromServer();
      };
      window.addEventListener('focus', refreshWhenVisible);
      document.addEventListener('visibilitychange', refreshWhenVisible);
      unsub.push(() => window.removeEventListener('focus', refreshWhenVisible));
      unsub.push(() => document.removeEventListener('visibilitychange', refreshWhenVisible));
      if (typeof client.channel === 'function') {
        const channel = client
          .channel(`account-plan:${id}`)
          .on(
            'postgres_changes',
            {
              event: 'UPDATE',
              schema: 'public',
              table: 'account_plans',
              filter: `user_id=eq.${id}`,
            },
            () => void refreshFromServer(),
          )
          .subscribe();
        unsub.push(() => {
          void client.removeChannel(channel);
        });
      }
      setState('ready');
      setMessage('');
      void syncPlanMaterialFiles(id, usePlanStore.getState()).catch(() => {
        // The plan remains usable offline; another sync attempt will run after the next sign-in.
      });
    }
    async function waitForVerifiedSession() {
      for (let attempt = 0; attempt < 40 && active; attempt += 1) {
        const { data, error } = await client.rpc('current_session_is_verified');
        if (error) throw new Error(error.message);
        if (data === true) return true;
        await new Promise((resolve) => window.setTimeout(resolve, 250));
      }
      return false;
    }
    async function load() {
      // verifyOtp публикует auth-сессию немного раньше, чем email-login успевает
      // записать её как подтверждённую. Ждём серверную отметку перед синхронизацией.
      const verified = await waitForVerifiedSession();
      if (!active) return;
      if (!verified) {
        await client.auth.signOut({ scope: 'local' });
        window.location.replace('/profile?signup-confirmed=1');
        return;
      }
      const { data, error } = await table()
        .select('revision,payload')
        .eq('user_id', id)
        .maybeSingle();
      if (!active) return;
      if (error) throw new Error(error.message);
      revision = data?.revision ?? null;
      queue = JSON.parse(sessionStorage.getItem(key) ?? '[]');
      if (queue.length && queue[0]!.revision === revision) {
        queue.shift();
        persistQueue();
      }
      if (queue.length && queue[0]!.base !== revision) {
        const pending = queue[0]!;
        const isRecent =
          typeof pending.queuedAt === 'number' && Date.now() - pending.queuedAt < 5 * 60 * 1000;
        if (isRecent) {
          // Запись могла не завершиться непосредственно перед обновлением
          // страницы. Повторяем только свежую очередь этой вкладки.
          pending.base = revision;
          pending.retries = (pending.retries ?? 0) + 1;
        } else {
          // Старые очереди без временной метки могут принадлежать другой
          // сессии и не должны перезаписывать актуальный серверный план.
          queue = [];
        }
        persistQueue();
      }
      const payload: unknown = queue.at(-1)?.payload ?? data?.payload;
      if (payload) {
        if (!validateBackup(payload) || payload.version !== 2 || !payload.microBreaks)
          throw new Error('Повреждена копия плана.');
        restore(payload);
        ready();
        void flush();
        return;
      }
      // Для нового аккаунта текущее состояние браузера становится первой
      // облачной копией без дополнительного экрана выбора.
      ready();
      enqueue();
    }
    void load().catch(fail);
    return () => {
      active = false;
      unsub.forEach((stop) => stop());
      restore(guest);
      resume.forEach((fn) => fn());
    };
  }, [id, key, retry]);

  if (state === 'ready')
    return (
      <AccountSavingContext.Provider value={Boolean(message)}>
        {children}
      </AccountSavingContext.Provider>
    );
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 p-6">
      {state === 'loading' && <p role="status">Загрузка плана из аккаунта…</p>}
      {state === 'error' && (
        <>
          <p role="alert">Ошибка синхронизации: {message}</p>
          <Button onClick={retryLoad}>Повторить</Button>
        </>
      )}
      {state !== 'loading' && (
        <Button variant="ghost" onClick={() => void supabase?.auth.signOut({ scope: 'local' })}>
          Выйти в гостевой режим
        </Button>
      )}
    </main>
  );
}

export function AccountWorkspace({ children }: { children: ReactNode }) {
  const user = useAccount();
  const passwordRecovery =
    new URLSearchParams(window.location.search).get('password-recovery') === '1';
  const signupConfirmed =
    new URLSearchParams(window.location.search).get('signup-confirmed') === '1';
  if (supabase && user === undefined) return <p role="status">Загрузка аккаунта…</p>;
  // Ссылка восстановления создаёт временную auth-сессию, но не подтверждённую
  // рабочую сессию. Не запускаем синхронизацию до смены пароля и нового входа.
  if (user && (passwordRecovery || signupConfirmed)) return <>{children}</>;
  return user ? (
    <SignedInWorkspace key={user.id} id={user.id}>
      {children}
    </SignedInWorkspace>
  ) : (
    <>{children}</>
  );
}
