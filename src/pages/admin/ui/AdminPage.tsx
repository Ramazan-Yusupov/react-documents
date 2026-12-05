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
  const [revealCode, setRevealCode] = useState<string>();
  const [isLoading, setIsLoading] = useState(true);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const result = await getAdminUsers(1, revealCode);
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
      const result = await getAuditLogs(targetUserId, revealCode);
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

  useEffect(() => {
    const query = search.trim();
    if (query.length !== 4) return;
    const timer = window.setTimeout(() => {
      void getAdminUsers(1, query)
        .then((result) => {
          setUsers(result.users);
          setRevealCode(result.selfRevealed ? query : undefined);
        })
        .catch(() => setRevealCode(undefined));
    }, 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  const changeSearch = (value: string) => {
    setSearch(value);
    if (revealCode && value.trim() !== revealCode) {
      setRevealCode(undefined);
      void getAdminUsers().then((result) => setUsers(result.users));
    }
  };

  const filteredUsers = useMemo(() => {
    const query = search.trim().toLowerCase();
    return users.filter(
      (user) =>
        (revealCode && query === revealCode
          ? user.role === 'superadmin'
          : !query || user.email.toLowerCase().includes(query) || user.id.includes(query)) &&
        (roleFilter === 'all' || user.role === roleFilter) &&
        (statusFilter === 'all' || user.status === statusFilter),
    );
  }, [users, search, roleFilter, statusFilter, revealCode]);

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
              onChange={(event) => changeSearch(event.target.value)}
            />
            <Select
              aria-label="Фильтр по роли"
              value={roleFilter}
              onChange={(event) => setRoleFilter(event.target.value)}
              options={[
                { value: 'all', label: 'Все роли' },
                { value: 'user', label: 'USER' },
                { value: 'admin', label: 'ADMIN' },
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
    <article className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60">
      <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-start sm:justify-between sm:p-5">
        <div className="min-w-0">
          <p className="truncate text-base font-semibold text-white sm:text-lg">{user.email}</p>
          <p className="mt-1 text-xs text-gray-500">Учетная запись пользователя</p>
        </div>
        <div className="flex shrink-0 flex-wrap gap-2">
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
        </div>
      </div>

      <div className="grid gap-3 p-4 sm:grid-cols-3 sm:p-5">
        <UserFact label="ID пользователя" value={user.id} mono />
        <UserFact label="Дата регистрации" value={formatDate(user.createdAt)} />
        <UserFact label="Последний вход" value={formatDate(user.lastSignInAt)} />
      </div>

      {user.banReason && (
        <div className="mx-4 mb-4 rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 sm:mx-5 sm:mb-5">
          <p className="text-xs font-semibold uppercase tracking-wide text-red-400">
            Причина блокировки
          </p>
          <p className="mt-1 text-sm text-red-200">{user.banReason}</p>
          {user.bannedUntil && (
            <p className="mt-1 text-xs text-red-300/70">До: {formatDate(user.bannedUntil)}</p>
          )}
        </div>
      )}

      <div className="flex flex-col gap-3 border-t border-white/10 bg-white/[0.02] p-4 sm:p-5 lg:flex-row lg:items-end lg:justify-between">
        <div className="min-h-11">
          {actorRole === 'superadmin' && !protectedUser ? (
            <div className="w-full sm:w-44">
              <p className="mb-1.5 text-xs font-medium text-gray-500">Роль доступа</p>
              <Select
                aria-label={`Роль ${user.email}`}
                value={user.role}
                onChange={(event) => changeRole(event.target.value)}
                options={[
                  { value: 'user', label: 'USER' },
                  { value: 'admin', label: 'ADMIN' },
                ]}
              />
            </div>
          ) : (
            <p className="max-w-md text-xs text-gray-600">
              {protectedUser
                ? 'Защищённая учетная запись владельца системы'
                : 'Изменение роли доступно только SUPERADMIN'}
            </p>
          )}
        </div>

        <div className="grid gap-2 sm:flex sm:flex-wrap sm:justify-end">
          <Button size="sm" variant="ghost" icon={<FaBookOpen />} onClick={() => onLog(user)}>
            Открыть журнал
          </Button>
          {actorRole === 'superadmin' &&
            !protectedUser &&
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

function UserFact({
  label,
  value,
  mono = false,
}: {
  label: string;
  value: string;
  mono?: boolean;
}) {
  return (
    <div className="min-w-0 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
      <p className="text-xs text-gray-500">{label}</p>
      <p
        className={`mt-1 truncate text-sm text-gray-200 ${mono ? 'font-mono text-xs' : ''}`}
        title={value}
      >
        {value}
      </p>
    </div>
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
          <p className="text-xs text-gray-500">Последние 200 действий и системных событий</p>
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
        <div className="grid gap-3 p-3 sm:p-4">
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
  const details = Object.entries(log.details ?? {});
  return (
    <article className="overflow-hidden rounded-xl border border-white/10 bg-black/20">
      <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <p className="font-semibold text-blue-300">{eventLabel(log.event_type)}</p>
          <p className="mt-1 text-xs text-gray-500">{formatDate(log.created_at)}</p>
        </div>
        <Badge text={log.severity.toUpperCase()} color={colors[log.severity]} size="sm" />
      </div>

      <div className="grid gap-2 p-4 sm:grid-cols-2 lg:grid-cols-3">
        {details.length === 0 ? (
          <p className="text-sm text-gray-500">Дополнительных данных нет</p>
        ) : (
          details.map(([key, value]) => (
            <div
              key={key}
              className="min-w-0 rounded-lg border border-white/10 bg-slate-950/70 px-3 py-2"
            >
              <p className="text-[11px] uppercase tracking-wide text-gray-600">
                {detailLabel(key)}
              </p>
              <p className="mt-1 break-words text-sm text-gray-200">{detailValue(value)}</p>
            </div>
          ))
        )}
      </div>

      <details className="border-t border-white/10 px-4 py-3 text-xs text-gray-500">
        <summary className="cursor-pointer select-none hover:text-gray-300">
          Технические данные
        </summary>
        <dl className="mt-3 grid gap-2 sm:grid-cols-3">
          <div>
            <dt className="text-gray-600">Запрос</dt>
            <dd className="break-all">{log.request_id || 'нет'}</dd>
          </div>
          <div>
            <dt className="text-gray-600">Инициатор</dt>
            <dd className="break-all">{log.actor_id || 'система'}</dd>
          </div>
          <div>
            <dt className="text-gray-600">Пользователь</dt>
            <dd className="break-all">{log.target_user_id || 'не указан'}</dd>
          </div>
        </dl>
      </details>
    </article>
  );
}

function detailLabel(key: string) {
  const labels: Record<string, string> = {
    target_email: 'Пользователь',
    previous_role: 'Предыдущая роль',
    new_role: 'Новая роль',
    reason: 'Причина',
    days: 'Срок блокировки, дней',
    banned_until: 'Заблокирован до',
    deleted_by: 'Удалил',
    file_name: 'Файл',
    source_format: 'Исходный формат',
    target_format: 'Новый формат',
    status: 'Статус',
  };
  return labels[key] ?? key.replaceAll('_', ' ');
}

function detailValue(value: unknown) {
  if (value === null || value === undefined || value === '') return 'не указано';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) {
    return formatDate(value);
  }
  if (typeof value === 'object') return JSON.stringify(value);
  return String(value);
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
