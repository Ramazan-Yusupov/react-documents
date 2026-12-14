import { useUserRole, type UserRole } from '@/features/account';
import {
  ADMIN_AUDIT_EVENT,
  activateSuperadmin,
  banAdminUser,
  deleteAdminUser,
  getAdminStats,
  getAdminNotifications,
  getAdminUsers,
  getAuditLogs,
  isSuperadminActivated,
  markAdminNotificationsRead,
  setAdminUserQuotas,
  setAdminUserRole,
  unbanAdminUser,
  type AdminUser,
  type AdminStats,
  type AuditLog,
} from '@/features/admin';
import { PAGES } from '@/shared/config';
import { Badge, Button, Input, Modal, Select, toast } from '@/shared/ui';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FaBan,
  FaBookOpen,
  FaBell,
  FaChartSimple,
  FaDownload,
  FaFolderOpen,
  FaRotate,
  FaShieldHalved,
  FaSliders,
  FaTrash,
  FaUserShield,
} from 'react-icons/fa6';
import { Navigate } from 'react-router-dom';
import { AdminUserFilesPanel } from './AdminUserFilesPanel';

type View = 'users' | 'audit' | 'security' | 'stats' | 'files' | 'notifications';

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
  if (!isSuperadminActivated()) return <Navigate to={PAGES.TODAY} replace />;
  return <AdminPanel actorRole={access.role} />;
}

function AdminPanel({ actorRole }: { actorRole: Extract<UserRole, 'admin' | 'superadmin'> }) {
  const [view, setView] = useState<View>('users');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [notifications, setNotifications] = useState<AuditLog[]>([]);
  const [notificationLastReadAt, setNotificationLastReadAt] = useState('1970-01-01T00:00:00.000Z');
  const [notificationUnreadCount, setNotificationUnreadCount] = useState(0);
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [fileAccessUser, setFileAccessUser] = useState<AdminUser | null>(null);
  const [fileAccessReason, setFileAccessReason] = useState('');
  const [activeFileAccessReason, setActiveFileAccessReason] = useState('');
  const [search, setSearch] = useState('');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [accessCode, setAccessCode] = useState('');
  const [isActivating, setIsActivating] = useState(false);
  const [pendingAction, setPendingAction] = useState<{
    action: () => Promise<unknown>;
    success: string;
    resolve: (completed: boolean) => void;
  } | null>(null);
  const [isLoading, setIsLoading] = useState(true);

  const loadUsers = async () => {
    setIsLoading(true);
    try {
      const result = await getAdminUsers(1);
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

  const loadStats = async () => {
    setIsLoading(true);
    try {
      const result = await getAdminStats();
      setStats(result.stats);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось загрузить статистику.');
    } finally {
      setIsLoading(false);
    }
  };

  const loadNotifications = async (silent = false) => {
    if (!silent) setIsLoading(true);
    try {
      const result = await getAdminNotifications();
      setNotifications(result.notifications);
      setNotificationLastReadAt(result.lastReadAt);
      setNotificationUnreadCount(result.unreadCount);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось загрузить уведомления.');
    } finally {
      if (!silent) setIsLoading(false);
    }
  };

  const markNotificationsRead = async () => {
    try {
      const result = await markAdminNotificationsRead();
      setNotificationLastReadAt(result.lastReadAt);
      setNotificationUnreadCount(0);
      toast.success('Уведомления отмечены прочитанными.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось обновить уведомления.');
    }
  };

  useEffect(() => {
    let active = true;
    void getAdminUsers()
      .then((result) => {
        if (active) {
          setUsers(result.users);
        }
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
    void getAdminNotifications()
      .then((result) => {
        setNotifications(result.notifications);
        setNotificationLastReadAt(result.lastReadAt);
        setNotificationUnreadCount(result.unreadCount);
      })
      .catch(() => undefined);
    const refresh = () => void loadNotifications(true);
    window.addEventListener(ADMIN_AUDIT_EVENT, refresh);
    return () => window.removeEventListener(ADMIN_AUDIT_EVENT, refresh);
  }, []);

  const revealSelfFromSearch = async () => {
    if (actorRole !== 'superadmin' || !search.trim()) return;
    try {
      await activateSuperadmin(search.trim());
      setSearch('');
      await loadUsers();
      toast.success('Управление SUPERADMIN активировано на 15 минут.');
    } catch {
      // Обычный поисковый запрос не должен показывать ошибку доступа.
    }
  };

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

  const requestUserFiles = (user: AdminUser) => {
    setFileAccessUser(user);
    setFileAccessReason('');
  };

  const openUserFiles = () => {
    const reason = fileAccessReason.trim();
    if (!fileAccessUser || reason.length < 5) {
      toast.error('Укажите понятную причину просмотра — минимум 5 символов.');
      return;
    }
    setSelectedUser(fileAccessUser);
    setActiveFileAccessReason(reason);
    setFileAccessUser(null);
    setFileAccessReason('');
    setView('files');
  };

  const executeAction = async (action: () => Promise<unknown>, success: string) => {
    try {
      await action();
      toast.success(success);
      await loadUsers();
      if (view === 'audit') await loadLogs(selectedUser?.id);
      return true;
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Операция не выполнена.');
      return false;
    }
  };

  const runAction = (action: () => Promise<unknown>, success: string): Promise<boolean> => {
    if (actorRole !== 'superadmin' || isSuperadminActivated()) {
      return executeAction(action, success);
    }
    return new Promise((resolve) => setPendingAction({ action, success, resolve }));
  };

  const closeActivation = () => {
    pendingAction?.resolve(false);
    setPendingAction(null);
    setAccessCode('');
  };

  const confirmActivation = async () => {
    if (!pendingAction || !accessCode.trim()) return;
    setIsActivating(true);
    try {
      await activateSuperadmin(accessCode.trim());
      const pending = pendingAction;
      setPendingAction(null);
      setAccessCode('');
      const completed = await executeAction(pending.action, pending.success);
      pending.resolve(completed);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Неверный код SUPERADMIN.');
    } finally {
      setIsActivating(false);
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

      <div className="flex flex-wrap gap-2 border-b border-white/10 pb-3">
        <Button
          size="sm"
          variant={view === 'notifications' ? 'primary' : 'ghost'}
          icon={<FaBell />}
          onClick={() => {
            setView('notifications');
            setSelectedUser(null);
            void loadNotifications();
          }}
        >
          Уведомления{notificationUnreadCount > 0 ? ` (${notificationUnreadCount})` : ''}
        </Button>
        <Button
          size="sm"
          variant={view === 'security' ? 'primary' : 'ghost'}
          icon={<FaShieldHalved />}
          onClick={() => {
            setView('security');
            setSelectedUser(null);
            void loadLogs();
          }}
        >
          Безопасность
        </Button>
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
        <Button
          size="sm"
          variant={view === 'stats' ? 'primary' : 'ghost'}
          icon={<FaChartSimple />}
          onClick={() => {
            setView('stats');
            setSelectedUser(null);
            void loadStats();
          }}
        >
          Статистика
        </Button>
      </div>

      {view === 'notifications' ? (
        <AuditList
          key="notifications"
          logs={notifications}
          isLoading={isLoading}
          selectedUser={null}
          notificationMode
          lastReadAt={notificationLastReadAt}
          unreadCount={notificationUnreadCount}
          onMarkAllRead={() => void markNotificationsRead()}
        />
      ) : view === 'users' ? (
        <>
          <section className="grid gap-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4 md:grid-cols-[1fr_180px_180px_auto]">
            <Input
              aria-label="Поиск пользователей"
              placeholder="Поиск по email или ID…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') void revealSelfFromSearch();
              }}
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
                  onFiles={requestUserFiles}
                  onAction={runAction}
                />
              ))
            )}
            {!isLoading && filteredUsers.length === 0 && (
              <p className="py-8 text-center text-gray-500">Пользователи не найдены</p>
            )}
          </div>
        </>
      ) : view === 'files' && selectedUser ? (
        <AdminUserFilesPanel
          user={selectedUser}
          reason={activeFileAccessReason}
          onBack={() => {
            setView('users');
            setSelectedUser(null);
            setActiveFileAccessReason('');
          }}
        />
      ) : view === 'audit' ? (
        <AuditList
          key={selectedUser?.id ?? 'global'}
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
      ) : view === 'security' ? (
        <AuditList
          key="security"
          logs={logs}
          isLoading={isLoading}
          selectedUser={null}
          securityOnly
        />
      ) : (
        <StatsPanel stats={stats} isLoading={isLoading} onRefresh={loadStats} />
      )}

      <Modal
        open={Boolean(fileAccessUser)}
        onClose={() => {
          setFileAccessUser(null);
          setFileAccessReason('');
        }}
        title="Доступ к файлам пользователя"
      >
        <div className="grid gap-4">
          <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-100">
            Это конфиденциальный режим только для администраторов. Причина, просмотр каждого файла и
            скачивание будут записаны в журнал с уровнем WARNING.
          </div>
          <p className="break-all text-sm text-gray-400">Пользователь: {fileAccessUser?.email}</p>
          <Input
            autoFocus
            label="Причина просмотра"
            placeholder="Например: проверка обращения №…"
            value={fileAccessReason}
            onChange={(event) => setFileAccessReason(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') openUserFiles();
            }}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button
              variant="ghost"
              onClick={() => {
                setFileAccessUser(null);
                setFileAccessReason('');
              }}
            >
              Отмена
            </Button>
            <Button icon={<FaFolderOpen />} onClick={openUserFiles}>
              Открыть только для просмотра
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={Boolean(pendingAction)}
        onClose={closeActivation}
        title="Подтверждение SUPERADMIN"
      >
        <div className="grid gap-4">
          <p className="text-sm text-gray-400">
            Введите дополнительный код, чтобы активировать управляющие действия на 15 минут.
          </p>
          <Input
            autoFocus
            label="Код SUPERADMIN"
            type="password"
            autoComplete="off"
            value={accessCode}
            onChange={(event) => setAccessCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void confirmActivation();
            }}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" disabled={isActivating} onClick={closeActivation}>
              Отмена
            </Button>
            <Button
              variant="primary"
              disabled={isActivating || !accessCode.trim()}
              onClick={() => void confirmActivation()}
            >
              {isActivating ? 'Проверка…' : 'Активировать'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function StatsPanel({
  stats,
  isLoading,
  onRefresh,
}: {
  stats: AdminStats | null;
  isLoading: boolean;
  onRefresh: () => Promise<void>;
}) {
  if (isLoading && !stats) {
    return <p className="py-10 text-center text-gray-400">Загрузка статистики…</p>;
  }
  if (!stats) {
    return <p className="py-10 text-center text-gray-500">Статистика пока недоступна</p>;
  }
  const storageSize = stats.files.sizeBytes + stats.conversions.sizeBytes;
  return (
    <section className="grid gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Состояние системы</h2>
          <p className="text-xs text-gray-500">Обновлено: {formatDate(stats.generatedAt)}</p>
        </div>
        <Button variant="ghost" icon={<FaRotate />} disabled={isLoading} onClick={onRefresh}>
          Обновить
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard
          label="Пользователи"
          value={stats.users.total}
          hint={`${stats.users.active} активных`}
        />
        <StatCard
          label="Файлы материалов"
          value={stats.files.total}
          hint={formatBytes(stats.files.sizeBytes)}
        />
        <StatCard
          label="Конвертации"
          value={stats.conversions.total}
          hint={`${stats.conversions.finished} завершено`}
        />
        <StatCard
          label="Хранилище"
          value={formatBytes(storageSize)}
          hint="Материалы и конвертации"
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <StatsGroup title="Роли и доступ">
          <StatsLine label="USER" value={stats.users.user} />
          <StatsLine label="ADMIN" value={stats.users.admin} />
          <StatsLine label="SUPERADMIN" value={stats.users.superadmin} />
          <StatsLine
            label="Заблокированы"
            value={stats.users.banned}
            danger={stats.users.banned > 0}
          />
        </StatsGroup>
        <StatsGroup title="Конвертации">
          <StatsLine label="В очереди" value={stats.conversions.queued} />
          <StatsLine label="Обрабатываются" value={stats.conversions.processing} />
          <StatsLine label="Завершены" value={stats.conversions.finished} />
          <StatsLine
            label="С ошибкой"
            value={stats.conversions.error}
            danger={stats.conversions.error > 0}
          />
        </StatsGroup>
        <StatsGroup title="Активность">
          <StatsLine label="События за 24 часа" value={stats.activity.events24h} />
          <StatsLine
            label="Ошибки за 24 часа"
            value={stats.activity.errors24h}
            danger={stats.activity.errors24h > 0}
          />
          <StatsLine label="Активные планы за 7 дней" value={stats.activity.activePlans7d} />
        </StatsGroup>
      </div>
    </section>
  );
}

function StatCard({ label, value, hint }: { label: string; value: string | number; hint: string }) {
  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
      <p className="text-xs uppercase tracking-wide text-gray-500">{label}</p>
      <p className="mt-2 text-2xl font-bold text-white">{value}</p>
      <p className="mt-1 text-xs text-blue-300">{hint}</p>
    </div>
  );
}

function StatsGroup({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4">
      <h3 className="mb-3 font-bold text-white">{title}</h3>
      <div className="grid gap-2">{children}</div>
    </div>
  );
}

function StatsLine({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: number;
  danger?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2 text-sm">
      <span className="text-gray-400">{label}</span>
      <span className={danger ? 'font-bold text-red-400' : 'font-bold text-gray-100'}>{value}</span>
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ', 'ТБ'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ${units[unit]}`;
}

function UserRow({
  user,
  actorRole,
  onLog,
  onFiles,
  onAction,
}: {
  user: AdminUser;
  actorRole: 'admin' | 'superadmin';
  onLog: (user: AdminUser) => void;
  onFiles: (user: AdminUser) => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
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

      <div className="grid gap-3 border-t border-white/10 px-4 py-4 sm:grid-cols-3 sm:px-5">
        <UserFact
          label="Хранилище материалов"
          value={formatBytes(user.materialStorageLimitBytes)}
        />
        <UserFact label="Максимальный файл" value={formatBytes(user.maxFileSizeBytes)} />
        <UserFact label="Конвертации в месяц" value={String(user.monthlyConversionLimit)} />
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
          {actorRole === 'superadmin' && !protectedUser && (
            <QuotaEditor user={user} onAction={onAction} />
          )}
          <Button size="sm" variant="ghost" icon={<FaBookOpen />} onClick={() => onLog(user)}>
            Открыть журнал
          </Button>
          {!protectedUser && (actorRole === 'superadmin' || user.role === 'user') && (
            <Button size="sm" variant="ghost" icon={<FaFolderOpen />} onClick={() => onFiles(user)}>
              Просмотреть материалы
            </Button>
          )}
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

function QuotaEditor({
  user,
  onAction,
}: {
  user: AdminUser;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
}) {
  const [open, setOpen] = useState(false);
  const [storageMb, setStorageMb] = useState(
    Number((user.materialStorageLimitBytes / 1024 ** 2).toFixed(2)),
  );
  const [maxFileMb, setMaxFileMb] = useState(user.maxFileSizeBytes / 1024 ** 2);
  const [conversions, setConversions] = useState(user.monthlyConversionLimit);

  const save = async () => {
    const materialStorageLimitBytes = Math.round(storageMb * 1024 ** 2);
    const maxFileSizeBytes = Math.round(maxFileMb * 1024 ** 2);
    if (storageMb < 50 || storageMb > 1_048_576) {
      toast.error('Хранилище: от 50 до 1 048 576 МБ.');
      return;
    }
    if (maxFileMb < 1 || maxFileMb > 500 || maxFileSizeBytes > materialStorageLimitBytes) {
      toast.error('Размер файла: от 1 до 500 МБ и не больше общего хранилища.');
      return;
    }
    if (!Number.isInteger(conversions) || conversions < 0 || conversions > 10_000) {
      toast.error('Количество конвертаций: от 0 до 10 000.');
      return;
    }
    const completed = await onAction(
      () =>
        setAdminUserQuotas(user.id, {
          materialStorageLimitBytes,
          maxFileSizeBytes,
          monthlyConversionLimit: conversions,
        }),
      'Лимиты пользователя обновлены.',
    );
    if (completed) setOpen(false);
  };

  return (
    <>
      <Button size="sm" variant="secondary" icon={<FaSliders />} onClick={() => setOpen(true)}>
        Настроить лимиты
      </Button>
      <Modal open={open} onClose={() => setOpen(false)} title={`Лимиты: ${user.email}`}>
        <div className="grid gap-4">
          <Input
            label="Лимит хранилища, МБ"
            hint="Например: 100, 300 или 600 МБ"
            type="number"
            min="50"
            max="1048576"
            step="1"
            value={storageMb}
            onChange={(event) => setStorageMb(Number(event.target.value))}
          />
          <Input
            label="Максимальный размер файла, МБ"
            type="number"
            min="1"
            max="500"
            step="1"
            value={maxFileMb}
            onChange={(event) => setMaxFileMb(Number(event.target.value))}
          />
          <Input
            label="Серверные конвертации в месяц"
            type="number"
            min="0"
            max="10000"
            step="1"
            value={conversions}
            onChange={(event) => setConversions(Number(event.target.value))}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" onClick={() => setOpen(false)}>
              Отмена
            </Button>
            <Button variant="primary" onClick={() => void save()}>
              Сохранить
            </Button>
          </div>
        </div>
      </Modal>
    </>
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
  securityOnly = false,
  notificationMode = false,
  lastReadAt,
  unreadCount = 0,
  onMarkAllRead,
}: {
  logs: AuditLog[];
  isLoading: boolean;
  selectedUser: AdminUser | null;
  onBack?: () => void;
  securityOnly?: boolean;
  notificationMode?: boolean;
  lastReadAt?: string;
  unreadCount?: number;
  onMarkAllRead?: () => void;
}) {
  const [query, setQuery] = useState('');
  const [eventFilter, setEventFilter] = useState('all');
  const [severityFilter, setSeverityFilter] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const pageSize = 10;
  const scopedLogs = useMemo(
    () =>
      securityOnly
        ? logs.filter(
            (log) =>
              log.event_type.startsWith('auth.') ||
              log.event_type.startsWith('admin.') ||
              log.event_type.startsWith('superadmin.'),
          )
        : logs,
    [logs, securityOnly],
  );

  const eventOptions = useMemo(
    () =>
      [...new Set(scopedLogs.map((log) => log.event_type))]
        .sort((left, right) => eventLabel(left).localeCompare(eventLabel(right), 'ru'))
        .map((value) => ({ value, label: eventLabel(value) })),
    [scopedLogs],
  );

  const filteredLogs = useMemo(() => {
    const normalizedQuery = query.trim().toLowerCase();
    const from = dateFrom ? new Date(`${dateFrom}T00:00:00`).getTime() : null;
    const to = dateTo ? new Date(`${dateTo}T23:59:59.999`).getTime() : null;
    return scopedLogs.filter((log) => {
      const createdAt = new Date(log.created_at).getTime();
      const searchable =
        `${eventLabel(log.event_type)} ${log.event_type} ${JSON.stringify(log.details)}`.toLowerCase();
      return (
        (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (eventFilter === 'all' || log.event_type === eventFilter) &&
        (severityFilter === 'all' || log.severity === severityFilter) &&
        (from === null || createdAt >= from) &&
        (to === null || createdAt <= to)
      );
    });
  }, [scopedLogs, query, eventFilter, severityFilter, dateFrom, dateTo]);

  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(1);
  };
  const clearFilters = () => {
    setQuery('');
    setEventFilter('all');
    setSeverityFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
  };
  const exportLogs = (format: 'json' | 'csv') => {
    const date = new Date().toISOString().slice(0, 10);
    const scope = selectedUser
      ? `user-${selectedUser.id}`
      : notificationMode
        ? 'notifications'
        : securityOnly
          ? 'security'
          : 'all';
    const content =
      format === 'json' ? JSON.stringify(filteredLogs, null, 2) : auditLogsToCsv(filteredLogs);
    const blob = new Blob([content], {
      type: format === 'json' ? 'application/json;charset=utf-8' : 'text/csv;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `audit-${scope}-${date}.${format}`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60">
      <div className="flex items-center justify-between border-b border-white/10 p-4">
        <div>
          <h2 className="font-bold text-white">
            {selectedUser
              ? `Журнал: ${selectedUser.email}`
              : notificationMode
                ? 'Центр уведомлений'
                : securityOnly
                  ? 'Журнал безопасности'
                  : 'Общий журнал событий'}
          </h2>
          <p className="text-xs text-gray-500">
            {notificationMode
              ? `WARNING и выше · непрочитанных: ${unreadCount}`
              : securityOnly
                ? 'Попытки входа, временные ограничения и действия SUPERADMIN'
                : 'Последние 200 действий и системных событий'}
          </p>
        </div>
        {notificationMode && onMarkAllRead && (
          <Button
            size="sm"
            variant="secondary"
            disabled={unreadCount === 0}
            onClick={onMarkAllRead}
          >
            Отметить всё прочитанным
          </Button>
        )}
        {onBack && (
          <Button size="sm" variant="ghost" onClick={onBack}>
            Назад
          </Button>
        )}
      </div>
      <div className="grid gap-4 border-b border-white/10 p-4">
        <div className="grid gap-3 lg:grid-cols-[1fr_220px_180px]">
          <Input
            aria-label="Поиск по журналу"
            placeholder="Поиск по событию, файлу, email или причине…"
            value={query}
            onChange={(event) => updateFilter(setQuery, event.target.value)}
          />
          <Select
            aria-label="Тип события"
            value={eventFilter}
            onChange={(event) => updateFilter(setEventFilter, event.target.value)}
            options={[{ value: 'all', label: 'Все события' }, ...eventOptions]}
          />
          <Select
            aria-label="Важность события"
            value={severityFilter}
            onChange={(event) => updateFilter(setSeverityFilter, event.target.value)}
            options={[
              { value: 'all', label: 'Любая важность' },
              { value: 'info', label: 'INFO' },
              { value: 'warning', label: 'WARNING' },
              { value: 'error', label: 'ERROR' },
              { value: 'critical', label: 'CRITICAL' },
            ]}
          />
        </div>
        <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
          <div className="grid flex-1 gap-3 sm:grid-cols-2 lg:max-w-2xl">
            <Input
              label="С даты"
              type="date"
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(event) => updateFilter(setDateFrom, event.target.value)}
            />
            <Input
              label="По дату"
              type="date"
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(event) => updateFilter(setDateTo, event.target.value)}
            />
          </div>
          <div className="flex flex-wrap gap-2 lg:justify-end">
            <Button variant="ghost" onClick={clearFilters}>
              Сбросить фильтры
            </Button>
            <Button
              variant="secondary"
              icon={<FaDownload />}
              disabled={filteredLogs.length === 0}
              onClick={() => exportLogs('csv')}
            >
              Экспорт CSV
            </Button>
            <Button
              variant="secondary"
              icon={<FaDownload />}
              disabled={filteredLogs.length === 0}
              onClick={() => exportLogs('json')}
            >
              Экспорт JSON
            </Button>
          </div>
        </div>
      </div>
      {isLoading ? (
        <p className="p-8 text-center text-gray-400">Загрузка…</p>
      ) : scopedLogs.length === 0 ? (
        <p className="p-8 text-center text-gray-500">Событий пока нет</p>
      ) : filteredLogs.length === 0 ? (
        <p className="p-8 text-center text-gray-500">По заданным условиям событий нет</p>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-4 text-xs text-gray-500">
            <p>Найдено событий: {filteredLogs.length}</p>
            <p>
              Страница {currentPage} из {pageCount}
            </p>
          </div>
          <div className="grid gap-3 p-3 sm:p-4">
            {visibleLogs.map((log) => (
              <AuditRow
                key={log.id}
                log={log}
                unread={Boolean(notificationMode && lastReadAt && log.created_at > lastReadAt)}
              />
            ))}
          </div>
          {pageCount > 1 && (
            <div className="flex items-center justify-center gap-3 border-t border-white/10 p-4">
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage === 1}
                onClick={() => setPage((value) => Math.max(1, value - 1))}
              >
                Назад
              </Button>
              <span className="text-sm text-gray-400">
                {currentPage} / {pageCount}
              </span>
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage === pageCount}
                onClick={() => setPage((value) => Math.min(pageCount, value + 1))}
              >
                Далее
              </Button>
            </div>
          )}
        </>
      )}
    </section>
  );
}

function AuditRow({ log, unread = false }: { log: AuditLog; unread?: boolean }) {
  const colors = { info: 'gray', warning: 'yellow', error: 'red', critical: 'red' } as const;
  const details = Object.entries(log.details ?? {});
  return (
    <article className="overflow-hidden rounded-xl border border-white/10 bg-black/20">
      <div className="flex flex-col gap-3 border-b border-white/10 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-semibold text-blue-300">{eventLabel(log.event_type)}</p>
            {unread && <Badge text="НОВОЕ" color="blue" size="sm" />}
          </div>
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
              <p className="mt-1 break-words text-sm text-gray-200">{detailValue(key, value)}</p>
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
    method: 'Способ подтверждения',
    login: 'Логин или почта',
    stage: 'Этап входа',
    ip_address: 'IP-адрес',
    user_agent: 'Браузер и устройство',
    previous: 'Предыдущие лимиты',
    material_storage_limit_bytes: 'Хранилище, байт',
    max_file_size_bytes: 'Максимальный файл, байт',
    monthly_conversion_limit: 'Конвертации в месяц',
    size_bytes: 'Размер файла',
    file_size_bytes: 'Размер файла',
    mime_type: 'MIME-тип',
    day_number: 'Номер дня',
    trusted_until: 'Код снова потребуется после',
    remaining_days: 'Осталось без повторного кода, дней',
    visible_files: 'Показано файлов',
    total_files: 'Всего файлов',
    page: 'Страница',
    file_id: 'ID файла',
    material_id: 'ID материала',
  };
  return labels[key] ?? key.replaceAll('_', ' ');
}

function auditLogsToCsv(logs: AuditLog[]) {
  const header = ['Дата', 'Событие', 'Важность', 'Инициатор', 'Пользователь', 'Детали'];
  const rows = logs.map((log) => [
    formatDate(log.created_at),
    eventLabel(log.event_type),
    log.severity.toUpperCase(),
    log.actor_id ?? 'система',
    log.target_user_id ?? '',
    JSON.stringify(log.details),
  ]);
  return `\uFEFF${[header, ...rows]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(';'))
    .join('\r\n')}`;
}

function detailValue(key: string, value: unknown) {
  if (value === null || value === undefined || value === '') return 'не указано';
  if (key.endsWith('_bytes') && Number.isFinite(Number(value))) {
    return formatBytes(Number(value));
  }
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
    'user.quotas_changed': 'Изменение лимитов',
    'auth.login_verified': 'Подтверждённый вход',
    'auth.login_success': 'Успешный этап входа',
    'auth.login_failed': 'Неудачная попытка входа',
    'auth.login_blocked': 'Вход временно ограничен',
    'auth.trusted_device_created': 'Браузер подтверждён кодом',
    'auth.trusted_device_used': 'Вход с доверенного браузера',
    'auth.trusted_devices_revoked': 'Доверенные браузеры отключены',
    'superadmin.activated': 'Активация SUPERADMIN',
    'superadmin.activation_failed': 'Неудачная активация SUPERADMIN',
    'admin.activated': 'Активация админ-панели',
    'admin.activation_failed': 'Неудачная активация админ-панели',
    'admin.code_updated': 'Изменение персонального кода администратора',
    'admin.code_password_failed': 'Неверный пароль при изменении кода администратора',
    'calendar.reset': 'Сброс календаря',
    'calendar.reset_failed': 'Неудачная попытка сброса календаря',
    'backup.exported': 'Экспорт резервной копии',
    'backup.imported': 'Импорт резервной копии',
    'backup.restore_authorized': 'Подтверждение замены из резервной копии',
    'backup.restore_failed': 'Неудачное подтверждение замены из резервной копии',
    'plan.created': 'Создание данных пользователя',
    'plan.updated': 'Изменение карточек и материалов',
    'file.uploaded': 'Загрузка файла',
    'file.deleted': 'Удаление файла',
    'conversion.created': 'Запуск конвертации',
    'conversion.status_changed': 'Изменение статуса конвертации',
    'conversion.finished': 'Конвертация завершена',
    'conversion.failed': 'Ошибка конвертации',
    'admin.user_files_opened': 'Открытие материалов пользователя',
    'admin.user_file_viewed': 'Просмотр файла пользователя',
    'admin.user_file_downloaded': 'Скачивание файла пользователя',
  };
  return labels[event] ?? event;
}
