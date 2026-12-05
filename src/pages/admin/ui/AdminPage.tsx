import { useUserRole, type UserRole } from '@/features/account';
import {
  banAdminUser,
  deleteAdminUser,
  getAdminUsers,
  getAuditLogs,
  setAdminUserRole,
  unbanAdminUser,
  type AdminUser,
  type AuditLog,
} from '@/features/admin';
import { PAGES } from '@/shared/config';
import { Badge, Button, Input, Select, toast } from '@/shared/ui';
import { useEffect, useMemo, useState } from 'react';
import { FaBan, FaBookOpen, FaRotate, FaTrash, FaUserShield } from 'react-icons/fa6';
import { Navigate } from 'react-router-dom';

type View = 'users' | 'audit';

export function AdminPage() {
  const access = useUserRole();
  if (access.isLoading)
    return (
      <p role="status" className="text-gray-400">
        Проверка прав доступа…
      </p>
    );
  if (access.role !== 'admin' && access.role !== 'superadmin')
    return <Navigate to={PAGES.TODAY} replace />;
  return <AdminPanel actorRole={access.role} />;
}

function AdminPanel({ actorRole }: { actorRole: Extract<UserRole, 'admin' | 'superadmin'> }) {
  const [view, setView] = useState<View>('users');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [isLoading, setIsLoading] = useState(true);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const result = await getAdminUsers();
      setUsers(result.users);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось загрузить пользователей.');
    } finally {
      setIsLoading(false);
    }
  };

  const loadLogs = async (targetUserId?: string) => {
    setIsLoading(true);
    try {
      const result = await getAuditLogs(targetUserId);
      setLogs(result.logs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось загрузить журнал.');
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    void getAdminUsers()
      .then((result) => {
        if (active) setUsers(result.users);
      })
      .catch((error: unknown) => {
        if (active)
          toast.error(
            error instanceof Error ? error.message : 'Не удалось загрузить пользователей.',
          );
      })
      .finally(() => {
        if (active) setIsLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter(
      (user) =>
        (!query || user.email.toLowerCase().includes(query) || user.id.includes(query)) &&
        (roleFilter === 'all' || user.role === roleFilter) &&
        (statusFilter === 'all' || user.status === statusFilter),
    );
  }, [users, search, roleFilter, statusFilter]);

  const openUserLog = (user: AdminUser) => {
    setSelectedUser(user);
    setView('audit');
    void loadLogs(user.id);
  };

  const runAction = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      toast.success(success);
      await loadUsers();
      if (view === 'audit') await loadLogs(selectedUser?.id);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Операция не выполнена.');
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-white sm:text-3xl">Админ-панель</h1>
          <p className="mt-1 text-sm text-gray-400">
            Пользователи, роли, блокировки и журнал событий
          </p>
        </div>
        <Badge
          text={actorRole.toUpperCase()}
          color={actorRole === 'superadmin' ? 'yellow' : 'blue'}
        />
      </header>

      <div className="flex gap-2 border-b border-white/10 pb-3">
        <Button
          size="sm"
          variant={view === 'users' ? 'primary' : 'ghost'}
          icon={<FaUserShield />}
          onClick={() => {
            setView('users');
            setSelectedUser(null);
            void loadUsers();
          }}
        >
          Пользователи
        </Button>
        <Button
          size="sm"
          variant={view === 'audit' && !selectedUser ? 'primary' : 'ghost'}
          icon={<FaBookOpen />}
          onClick={() => {
            setView('audit');
            setSelectedUser(null);
            void loadLogs();
          }}
        >
          Общий журнал
        </Button>
      </div>

      {view === 'users' ? (
        <>
          <section className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4 md:grid-cols-[1fr_180px_180px_auto]">
            <Input
              aria-label="Поиск пользователей"
              placeholder="Поиск по email или ID…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
            <Select
              aria-label="Фильтр по роли"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              options={[
                { value: 'all', label: 'Все роли' },
                { value: 'user', label: 'USER' },
                { value: 'admin', label: 'ADMIN' },
                { value: 'superadmin', label: 'SUPERADMIN' },
              ]}
            />
            <Select
              aria-label="Фильтр по статусу"
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              options={[
                { value: 'all', label: 'Все статусы' },
                { value: 'active', label: 'Активные' },
                { value: 'banned', label: 'Заблокированные' },
              ]}
            />
            <Button variant="ghost" icon={<FaRotate />} onClick={loadUsers}>
              Обновить
            </Button>
          </section>
          <p className="text-sm text-gray-500">Найдено пользователей: {filteredUsers.length}</p>
          <div className="flex flex-col gap-3">
            {isLoading ? (
              <p role="status" className="py-8 text-center text-gray-400">
                Загрузка…
              </p>
            ) : (
              filteredUsers.map((user) => (
                <UserRow
                  key={user.id}
                  user={user}
                  actorRole={actorRole}
                  onLog={openUserLog}
                  onAction={runAction}
                />
              ))
            )}
            {!isLoading && filteredUsers.length === 0 && (
              <p className="py-8 text-center text-gray-500">Пользователи не найдены</p>
            )}
          </div>
        </>
      ) : (
        <AuditList
          logs={logs}
          isLoading={isLoading}
          selectedUser={selectedUser}
          onBack={
            selectedUser
              ? () => {
                  setView('users');
                  setSelectedUser(null);
                }
              : undefined
          }
        />
      )}
    </div>
  );
}

function UserRow({
  user,
  actorRole,
  onLog,
  onAction,
}: {
  user: AdminUser;
  actorRole: 'admin' | 'superadmin';
  onLog: (user: AdminUser) => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<void>;
}) {
  const protectedUser = user.role === 'superadmin';
  const changeRole = (role: string) => {
    if (role !== 'user' && role !== 'admin') return;
    void onAction(() => setAdminUserRole(user.id, role), 'Роль пользователя изменена.');
  };
  const ban = () => {
    const reason = window.prompt('Причина блокировки:')?.trim();
    if (!reason) return;
    const daysValue = window.prompt('Количество дней блокировки:', '30');
    if (!daysValue) return;
    const days = Number(daysValue);
    if (!Number.isFinite(days) || days < 1)
      return toast.error('Укажите корректное количество дней.');
    void onAction(() => banAdminUser(user.id, reason, days), 'Пользователь заблокирован.');
  };
  const remove = () => {
    if (!window.confirm(`Удалить аккаунт ${user.email} и связанные файлы?`)) return;
    void onAction(() => deleteAdminUser(user.id), 'Аккаунт удалён.');
  };
  return (
    <article className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="min-w-0">
          <p className="truncate font-semibold text-white">{user.email}</p>
          <p className="truncate text-xs text-gray-600" title={user.id}>
            {user.id}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            Регистрация: {formatDate(user.createdAt)} · Последний вход:{' '}
            {formatDate(user.lastSignInAt)}
          </p>
          {user.banReason && <p className="mt-1 text-xs text-red-300">Причина: {user.banReason}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Badge
            text={user.role.toUpperCase()}
            color={user.role === 'superadmin' ? 'yellow' : user.role === 'admin' ? 'blue' : 'gray'}
            size="sm"
          />
          <Badge
            text={user.status === 'banned' ? 'ЗАБЛОКИРОВАН' : 'АКТИВЕН'}
            color={user.status === 'banned' ? 'red' : 'green'}
            size="sm"
          />
          {actorRole === 'superadmin' && !protectedUser && (
            <Select
              aria-label={`Роль ${user.email}`}
              value={user.role}
              onChange={(event) => changeRole(event.target.value)}
              wrapperClassName="w-32"
              options={[
                { value: 'user', label: 'USER' },
                { value: 'admin', label: 'ADMIN' },
              ]}
            />
          )}
          <Button size="sm" variant="ghost" icon={<FaBookOpen />} onClick={() => onLog(user)}>
            Журнал
          </Button>
          {!protectedUser &&
            (user.status === 'banned' ? (
              <Button
                size="sm"
                variant="secondary"
                onClick={() =>
                  void onAction(() => unbanAdminUser(user.id), 'Пользователь разблокирован.')
                }
              >
                Разблокировать
              </Button>
            ) : (
              <Button size="sm" variant="dangerOutline" icon={<FaBan />} onClick={ban}>
                Заблокировать
              </Button>
            ))}
          {actorRole === 'superadmin' && !protectedUser && (
            <Button size="sm" variant="danger" icon={<FaTrash />} onClick={remove}>
              Удалить
            </Button>
          )}
        </div>
      </div>
    </article>
  );
}

function AuditList({
  logs,
  isLoading,
  selectedUser,
  onBack,
}: {
  logs: AuditLog[];
  isLoading: boolean;
  selectedUser: AdminUser | null;
  onBack?: () => void;
}) {
  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <div>
          <h2 className="font-bold text-white">
            {selectedUser ? `Журнал: ${selectedUser.email}` : 'Общий журнал событий'}
          </h2>
          <p className="text-xs text-gray-500">Последние 200 административных событий</p>
        </div>
        {onBack && (
          <Button size="sm" variant="ghost" onClick={onBack}>
            Назад
          </Button>
        )}
      </div>
      {isLoading ? (
        <p className="p-8 text-center text-gray-400">Загрузка…</p>
      ) : logs.length === 0 ? (
        <p className="p-8 text-center text-gray-500">Событий пока нет</p>
      ) : (
        <div className="divide-y divide-white/10">
          {logs.map((log) => (
            <AuditRow key={log.id} log={log} />
          ))}
        </div>
      )}
    </section>
  );
}

function AuditRow({ log }: { log: AuditLog }) {
  const colors = { info: 'gray', warning: 'yellow', error: 'red', critical: 'red' } as const;
  return (
    <article className="grid gap-2 p-4 sm:grid-cols-[170px_180px_1fr]">
      <div>
        <p className="text-sm text-white">{formatDate(log.created_at)}</p>
        <Badge text={log.severity.toUpperCase()} color={colors[log.severity]} size="sm" />
      </div>
      <div>
        <p className="font-semibold text-blue-300">{eventLabel(log.event_type)}</p>
        <p className="truncate text-xs text-gray-600" title={log.request_id}>
          {log.request_id}
        </p>
      </div>
      <pre className="overflow-x-auto whitespace-pre-wrap text-xs text-gray-400">
        {JSON.stringify(log.details, null, 2)}
      </pre>
    </article>
  );
}

function formatDate(value: string | null) {
  return value ? new Date(value).toLocaleString('ru-RU') : 'нет данных';
}

function eventLabel(event: string) {
  const labels: Record<string, string> = {
    'user.role_changed': 'Изменение роли',
    'user.banned': 'Блокировка пользователя',
    'user.unbanned': 'Разблокировка пользователя',
    'user.deleted': 'Удаление пользователя',
    'plan.created': 'Создание данных пользователя',
    'plan.updated': 'Изменение карточек и материалов',
    'file.uploaded': 'Загрузка файла',
    'file.deleted': 'Удаление файла',
    'conversion.created': 'Запуск конвертации',
    'conversion.status_changed': 'Изменение статуса конвертации',
    'conversion.finished': 'Конвертация завершена',
    'conversion.failed': 'Ошибка конвертации',
  };
  return labels[event] ?? event;
}
