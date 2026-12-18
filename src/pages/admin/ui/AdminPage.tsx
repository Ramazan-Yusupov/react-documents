import {
  canUseAdminArea,
  useFeatureAccess,
  useUserRole,
  type FeatureAccess,
  type FeatureKey,
  type UserRole,
} from '@/features/account';
import {
  ADMIN_AUDIT_EVENT,
  activateSuperadmin,
  banAdminUser,
  deleteAdminUser,
  getAdminAnalytics,
  getAdminStats,
  getAdminNotifications,
  getAdminUsers,
  getAuditLogs,
  isSuperadminActivated,
  markAdminNotificationsRead,
  setAdminUserQuotas,
  setAdminUserFeatureAccess,
  setAdminUserRole,
  unbanAdminUser,
  verifyAdminPassword,
  type AdminUser,
  type AdminAnalytics,
  type AdminStats,
  type AuditLog,
} from '@/features/admin';
import { PAGES } from '@/shared/config';
import {
  Badge,
  BarChart,
  Button,
  Calendar,
  Input,
  Modal,
  Select,
  toast,
  type CalendarCell,
} from '@/shared/ui';
import { Fragment, useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  FaBan,
  FaBookOpen,
  FaBell,
  FaChartSimple,
  FaDownload,
  FaFolderOpen,
  FaKey,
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
  const permissions = useFeatureAccess();
  if (access.isLoading || permissions.isLoading)
    return (
      <p role="status" className="text-gray-400">
        Проверка прав доступа…
      </p>
    );
  if (!canUseAdminArea(access.role, isSuperadminActivated()))
    return <Navigate to={PAGES.TODAY} replace />;
  return <AdminPanel actorRole={access.role} permissions={permissions} />;
}

type AdminActionAccess = Pick<
  FeatureAccess,
  'admin_ban_users' | 'admin_manage_quotas' | 'admin_delete_users' | 'admin_manage_roles'
>;

function AdminPanel({
  actorRole,
  permissions,
}: {
  actorRole: Extract<UserRole, 'admin' | 'superadmin'>;
  permissions: AdminActionAccess;
}) {
  const [view, setView] = useState<View>('stats');
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [actorId, setActorId] = useState('');
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [stats, setStats] = useState<AdminStats | null>(null);
  const [analytics, setAnalytics] = useState<AdminAnalytics | null>(null);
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
  const [deleteTarget, setDeleteTarget] = useState<AdminUser | null>(null);
  const [accessTarget, setAccessTarget] = useState<AdminUser | null>(null);
  const [featureSelection, setFeatureSelection] = useState<FeatureKey[]>([]);
  const [featurePassword, setFeaturePassword] = useState('');
  const [isSavingAccess, setIsSavingAccess] = useState(false);
  const [deleteCode, setDeleteCode] = useState('');
  const [isDeleting, setIsDeleting] = useState(false);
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
      setActorId(result.actorId);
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

  const loadOverview = async () => {
    setIsLoading(true);
    try {
      const [statsResult, analyticsResult, logsResult] = await Promise.all([
        getAdminStats(),
        getAdminAnalytics(90),
        getAuditLogs(),
      ]);
      setStats(statsResult.stats);
      setAnalytics(analyticsResult.analytics);
      setLogs(logsResult.logs);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось обновить обзор.');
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
    void Promise.all([getAdminUsers(), getAdminStats(), getAdminAnalytics(90), getAuditLogs()])
      .then(([usersResult, statsResult, analyticsResult, logsResult]) => {
        if (active) {
          setUsers(usersResult.users);
          setActorId(usersResult.actorId);
          setStats(statsResult.stats);
          setAnalytics(analyticsResult.analytics);
          setLogs(logsResult.logs);
        }
      })
      .catch((error: unknown) => {
        if (active)
          toast.error(error instanceof Error ? error.message : 'Не удалось загрузить dashboard.');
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

  const closeDeleteConfirmation = () => {
    if (isDeleting) return;
    setDeleteTarget(null);
    setDeleteCode('');
  };

  const confirmUserDeletion = async () => {
    if (!deleteTarget || !deleteCode.trim()) return;
    setIsDeleting(true);
    const deleted = await executeAction(
      () => deleteAdminUser(deleteTarget.id, deleteCode.trim()),
      'Аккаунт удалён.',
    );
    setIsDeleting(false);
    if (deleted) closeDeleteConfirmation();
  };

  const openFeatureAccess = (user: AdminUser) => {
    setAccessTarget(user);
    setFeatureSelection(
      user.role === 'admin'
        ? user.featureAccess
        : user.featureAccess.filter((feature) => !feature.startsWith('admin_')),
    );
    setFeaturePassword('');
  };

  const closeFeatureAccess = () => {
    if (isSavingAccess) return;
    setAccessTarget(null);
    setFeatureSelection([]);
    setFeaturePassword('');
  };

  const saveFeatureAccess = async () => {
    if (!accessTarget) return;
    setIsSavingAccess(true);
    let sensitiveGrantToken: string | undefined;
    const grantsDeletion =
      featureSelection.includes('admin_delete_users') &&
      !accessTarget.featureAccess.includes('admin_delete_users');
    if (grantsDeletion) {
      if (!featurePassword) {
        toast.error('Введите пароль SUPERADMIN для выдачи права удаления.');
        setIsSavingAccess(false);
        return;
      }
      try {
        const verification = await verifyAdminPassword(featurePassword);
        sensitiveGrantToken = verification.setupToken;
      } catch (error) {
        toast.error(error instanceof Error ? error.message : 'Не удалось подтвердить пароль.');
        setIsSavingAccess(false);
        return;
      }
    }
    const saved = await runAction(
      () => setAdminUserFeatureAccess(accessTarget.id, featureSelection, sensitiveGrantToken),
      'Персональные доступы обновлены.',
    );
    setIsSavingAccess(false);
    if (saved) closeFeatureAccess();
  };

  const openDashboardView = (nextView: Exclude<View, 'files'>) => {
    setView(nextView);
    setSelectedUser(null);
    if (nextView === 'stats') void loadOverview();
    else if (nextView === 'users') void loadUsers();
    else if (nextView === 'notifications') void loadNotifications();
    else void loadLogs();
  };

  const viewMeta = {
    stats: ['Обзор', 'Ключевые показатели и состояние системы'],
    notifications: ['Уведомления', 'События WARNING, ERROR и CRITICAL'],
    security: ['Безопасность', 'Входы, административные действия и предупреждения'],
    users: ['Пользователи', 'Роли, лимиты, материалы и состояние аккаунтов'],
    audit: [
      selectedUser ? `Журнал: ${selectedUser.email}` : 'Общий журнал',
      'История действий и системных событий',
    ],
    files: [
      selectedUser ? `Материалы: ${selectedUser.email}` : 'Материалы',
      'Конфиденциальный режим просмотра файлов',
    ],
  }[view];

  return (
    <div className="w-full">
      <div className="grid items-start lg:grid-cols-[260px_minmax(0,1fr)]">
        <aside className="border border-slate-800 bg-slate-950/70 p-3 lg:sticky lg:top-16 lg:min-h-[calc(100vh-4rem)] lg:rounded-none lg:border-y-0 lg:border-l-0">
          <div className="border-b border-white/10 px-2 pb-4 pt-2">
            <p className="text-xs uppercase tracking-[0.18em] text-blue-400">Управление</p>
            <h1 className="mt-2 text-xl font-bold text-white">Dashboard</h1>
            <div className="mt-3">
              <Badge
                text={actorRole.toUpperCase()}
                color={actorRole === 'superadmin' ? 'yellow' : 'blue'}
              />
            </div>
          </div>
          <nav
            aria-label="Разделы dashboard"
            className="mt-3 grid gap-1 sm:grid-cols-2 lg:grid-cols-1"
          >
            <DashboardNavButton
              active={view === 'stats'}
              icon={<FaChartSimple />}
              label="Обзор"
              onClick={() => openDashboardView('stats')}
            />
            <DashboardNavButton
              active={view === 'notifications'}
              icon={<FaBell />}
              label="Уведомления"
              badge={notificationUnreadCount}
              onClick={() => openDashboardView('notifications')}
            />
            <DashboardNavButton
              active={view === 'security'}
              icon={<FaShieldHalved />}
              label="Безопасность"
              onClick={() => openDashboardView('security')}
            />
            <DashboardNavButton
              active={view === 'users' || view === 'files'}
              icon={<FaUserShield />}
              label="Пользователи"
              onClick={() => openDashboardView('users')}
            />
            <DashboardNavButton
              active={view === 'audit'}
              icon={<FaBookOpen />}
              label="Общий журнал"
              onClick={() => openDashboardView('audit')}
            />
          </nav>
          <div className="mt-4 rounded-xl border border-white/10 bg-black/20 p-3 text-xs text-gray-500">
            Управляющие действия защищены ролью, персональным кодом и журналом аудита.
          </div>
        </aside>

        <section className="min-w-0 px-3 py-5 sm:px-5 lg:px-7 xl:px-9">
          <header className="mb-5 flex flex-wrap items-end justify-between gap-3 border-b border-white/10 pb-4">
            <div>
              <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Админ-панель</p>
              <h2 className="mt-1 text-2xl font-bold text-white sm:text-3xl">{viewMeta[0]}</h2>
              <p className="mt-1 text-sm text-gray-400">{viewMeta[1]}</p>
            </div>
            {view === 'stats' && (
              <Button
                variant="ghost"
                icon={<FaRotate />}
                disabled={isLoading}
                onClick={loadOverview}
              >
                Обновить
              </Button>
            )}
          </header>

          {view === 'notifications' ? (
            <AuditList
              key="notifications"
              logs={notifications}
              users={users}
              isLoading={isLoading}
              selectedUser={null}
              notificationMode
              lastReadAt={notificationLastReadAt}
              unreadCount={notificationUnreadCount}
              onMarkAllRead={() => void markNotificationsRead()}
            />
          ) : view === 'users' ? (
            <>
              <section className="mb-4 grid gap-3 rounded-2xl border border-slate-700 bg-slate-950/60 p-4 md:grid-cols-[1fr_180px_180px_auto]">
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
              <UsersTable
                users={filteredUsers}
                isLoading={isLoading}
                actorRole={actorRole}
                actorId={actorId}
                onLog={openUserLog}
                onFiles={requestUserFiles}
                onAction={runAction}
                onDelete={setDeleteTarget}
                onAccess={openFeatureAccess}
                permissions={permissions}
              />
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
              users={users}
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
              users={users}
              isLoading={isLoading}
              selectedUser={null}
              securityOnly
            />
          ) : (
            <StatsPanel
              stats={stats}
              analytics={analytics}
              logs={logs}
              isLoading={isLoading}
              actorRole={actorRole}
            />
          )}
        </section>
      </div>

      <Modal open={Boolean(accessTarget)} onClose={closeFeatureAccess} title="Персональные доступы">
        <div className="grid gap-4">
          <p className="break-all text-sm text-gray-400">
            Пользователь: <span className="text-white">{accessTarget?.email}</span>
          </p>
          <div className="grid gap-2">
            {(
              [
                ['conversion', 'Конвертация', 'Серверная конвертация файлов'],
                ['subscriptions', 'Тарифы', 'Закрытый предпросмотр будущих тарифов'],
                ['test_today', 'Тест‑Сегодня', 'Экспериментальная копия страницы «Сегодня»'],
                [
                  'admin_ban_users',
                  'Блокировка пользователей',
                  'Блокировка и разблокировка учетных записей',
                ],
                [
                  'admin_manage_quotas',
                  'Настройка лимитов',
                  'Изменение хранилища и максимального размера файла',
                ],
                [
                  'admin_delete_users',
                  'Удаление пользователей',
                  'Безвозвратное удаление после подтверждения персональным кодом',
                ],
                ['admin_manage_roles', 'Смена ролей', 'Назначение ролей USER и ADMIN'],
              ] as const
            ).map(([key, title, description]) => (
              <label
                key={key}
                className="flex cursor-pointer items-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3 hover:border-blue-500/40"
              >
                <input
                  type="checkbox"
                  className="mt-1 h-4 w-4 accent-blue-500"
                  checked={featureSelection.includes(key)}
                  disabled={key.startsWith('admin_') && accessTarget?.role !== 'admin'}
                  onChange={(event) =>
                    setFeatureSelection((current) =>
                      event.target.checked
                        ? [...current, key]
                        : current.filter((feature) => feature !== key),
                    )
                  }
                />
                <span>
                  <span className="block font-semibold text-white">{title}</span>
                  <span className="mt-1 block text-xs text-gray-500">{description}</span>
                </span>
              </label>
            ))}
          </div>
          {accessTarget?.role !== 'admin' && (
            <p className="text-xs text-amber-300">
              Управляющие права доступны только аккаунтам с ролью ADMIN.
            </p>
          )}
          {featureSelection.includes('admin_delete_users') &&
            !accessTarget?.featureAccess.includes('admin_delete_users') && (
              <Input
                label="Пароль SUPERADMIN"
                type="password"
                autoComplete="current-password"
                placeholder="Подтвердите выдачу опасного права"
                value={featurePassword}
                onChange={(event) => setFeaturePassword(event.target.value)}
              />
            )}
          <p className="text-xs text-gray-500">
            Изменения применятся после обновления страницы или следующего входа пользователя.
          </p>
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" disabled={isSavingAccess} onClick={closeFeatureAccess}>
              Отмена
            </Button>
            <Button disabled={isSavingAccess} onClick={() => void saveFeatureAccess()}>
              {isSavingAccess ? 'Сохранение…' : 'Сохранить доступы'}
            </Button>
          </div>
        </div>
      </Modal>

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

      <Modal
        open={Boolean(deleteTarget)}
        onClose={closeDeleteConfirmation}
        title="Подтверждение удаления аккаунта"
      >
        <div className="grid gap-4">
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-100">
            Аккаунт {deleteTarget?.email} и связанные файлы будут удалены без возможности
            восстановления.
          </div>
          <p className="text-sm text-gray-400">
            Введите персональный код активации админ-панели. Пароль аккаунта не требуется.
          </p>
          <Input
            autoFocus
            label="Персональный код администратора"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            value={deleteCode}
            onChange={(event) => setDeleteCode(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') void confirmUserDeletion();
            }}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" disabled={isDeleting} onClick={closeDeleteConfirmation}>
              Отмена
            </Button>
            <Button
              variant="danger"
              disabled={isDeleting || !deleteCode.trim()}
              onClick={() => void confirmUserDeletion()}
            >
              {isDeleting ? 'Проверка и удаление…' : 'Подтвердить удаление'}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}

function DashboardNavButton({
  active,
  icon,
  label,
  badge = 0,
  onClick,
}: {
  active: boolean;
  icon: ReactNode;
  label: string;
  badge?: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      className={`flex min-w-0 items-center gap-3 rounded-xl px-3 py-3 text-left text-sm font-semibold transition-colors ${
        active
          ? 'bg-blue-600 text-white shadow-lg shadow-blue-950/30'
          : 'text-gray-400 hover:bg-white/5 hover:text-white'
      }`}
      onClick={onClick}
    >
      <span className="shrink-0 text-base">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge > 0 && (
        <span className="min-w-6 shrink-0 rounded-full bg-red-500 px-1.5 py-0.5 text-center text-[11px] text-white">
          {badge > 99 ? '99+' : badge}
        </span>
      )}
    </button>
  );
}

function StatsPanel({
  stats,
  analytics,
  logs,
  isLoading,
  actorRole,
}: {
  stats: AdminStats | null;
  analytics: AdminAnalytics | null;
  logs: AuditLog[];
  isLoading: boolean;
  actorRole: 'admin' | 'superadmin';
}) {
  const [period, setPeriod] = useState<7 | 30 | 90>(7);
  const [dashboardNow] = useState(() => new Date());
  const activityData = useMemo(() => {
    return (analytics?.daily ?? []).slice(-period).map((day) => ({
      label: new Date(`${day.date}T12:00:00`).toLocaleDateString('ru-RU', {
        day: '2-digit',
        month: '2-digit',
      }),
      value: day.events,
    }));
  }, [analytics, period]);
  const periodTotals = useMemo(() => {
    return (analytics?.daily ?? []).slice(-period).reduce(
      (total, day) => ({
        events: total.events + day.events,
        registrations: total.registrations + day.registrations,
        files: total.files + day.files,
        fileBytes: total.fileBytes + day.fileBytes,
        conversions: total.conversions + day.conversions,
        conversionErrors: total.conversionErrors + day.conversionErrors,
      }),
      { events: 0, registrations: 0, files: 0, fileBytes: 0, conversions: 0, conversionErrors: 0 },
    );
  }, [analytics, period]);
  const calendarData = useMemo(() => {
    const now = dashboardNow;
    const year = now.getFullYear();
    const month = now.getMonth();
    const days = new Date(year, month + 1, 0).getDate();
    const leading = (new Date(year, month, 1).getDay() + 6) % 7;
    const cells: CalendarCell[] = Array.from({ length: days }, (_, index) => {
      const value = index + 1;
      const dateKey = `${year}-${String(month + 1).padStart(2, '0')}-${String(value).padStart(2, '0')}`;
      const events = analytics?.daily.find((day) => day.date === dateKey);
      const status = events?.errors
        ? 'missed'
        : events?.warning
          ? 'partial'
          : events?.events
            ? 'done'
            : 'rest';
      return {
        value,
        status,
        hint: events?.events ? `Событий: ${events.events}` : 'Событий нет',
      };
    });
    return {
      cells,
      leading,
      today: now.getDate(),
      title: now.toLocaleDateString('ru-RU', { month: 'long', year: 'numeric' }),
    };
  }, [analytics, dashboardNow]);
  const recentWarnings = useMemo(
    () => logs.filter((log) => log.severity !== 'info').slice(0, 4),
    [logs],
  );

  if (isLoading && (!stats || !analytics)) {
    return <p className="py-10 text-center text-gray-400">Загрузка статистики…</p>;
  }
  if (!stats) {
    return <p className="py-10 text-center text-gray-500">Статистика пока недоступна</p>;
  }
  const storageSize = stats.files.sizeBytes + stats.conversions.sizeBytes;
  return (
    <section className="grid gap-4">
      <div>
        <h2 className="text-lg font-bold text-white">Состояние системы</h2>
        <p className="text-xs text-gray-500">Обновлено: {formatDate(stats.generatedAt)}</p>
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

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.7fr)_340px]">
        <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Активность</p>
              <h3 className="mt-1 text-lg font-bold text-white">События системы</h3>
              <p className="mt-1 text-xs text-gray-500">
                Точная статистика за {period} дней: {periodTotals.events} событий
              </p>
            </div>
            <div className="flex rounded-xl border border-white/10 bg-black/20 p-1">
              {([7, 30, 90] as const).map((value) => (
                <button
                  key={value}
                  type="button"
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${period === value ? 'bg-white text-black' : 'text-gray-400 hover:text-white'}`}
                  onClick={() => setPeriod(value)}
                >
                  {value} дней
                </button>
              ))}
            </div>
          </div>
          <BarChart data={activityData} height={260} valueLabel="событий" className="mt-5" />
          <div className="mt-4 grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
            <AnalyticsFact label="Регистрации" value={periodTotals.registrations} />
            <AnalyticsFact
              label="Загружено файлов"
              value={`${periodTotals.files} · ${formatBytes(periodTotals.fileBytes)}`}
            />
            <AnalyticsFact label="Конвертации" value={periodTotals.conversions} />
            <AnalyticsFact
              label="Ошибки конвертации"
              value={periodTotals.conversionErrors}
              danger={periodTotals.conversionErrors > 0}
            />
          </div>
        </section>

        <section className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Календарь</p>
              <h3 className="mt-1 font-bold capitalize text-white">{calendarData.title}</h3>
            </div>
            <Badge
              text={`${calendarData.cells.reduce((sum, cell) => sum + (cell.status === 'rest' ? 0 : 1), 0)} активных дней`}
              color="blue"
              size="sm"
            />
          </div>
          <Calendar
            compact
            cells={calendarData.cells}
            leading={calendarData.leading}
            today={calendarData.today}
            weekdays={['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс']}
          />
          <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[10px] text-gray-500">
            <span>
              <b className="text-green-400">●</b> INFO
            </span>
            <span>
              <b className="text-yellow-400">●</b> WARNING
            </span>
            <span>
              <b className="text-red-400">●</b> ERROR+
            </span>
          </div>
        </section>
      </div>

      <div className="grid gap-4 xl:grid-cols-[360px_minmax(0,1fr)]">
        <RoleDistribution stats={stats} showSuperadmin={actorRole === 'superadmin'} />
        <section className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-5">
          <div className="mb-4 flex items-center justify-between gap-3">
            <div>
              <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Контроль</p>
              <h3 className="mt-1 font-bold text-white">Последние предупреждения</h3>
            </div>
            <Badge
              text={`${recentWarnings.length}`}
              color={recentWarnings.length ? 'yellow' : 'gray'}
              size="sm"
            />
          </div>
          {recentWarnings.length ? (
            <div className="grid gap-2">
              {recentWarnings.map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-black/20 px-3 py-2.5"
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-gray-200">
                      {eventLabel(log.event_type)}
                    </p>
                    <p className="mt-1 text-[11px] text-gray-500">{formatDate(log.created_at)}</p>
                  </div>
                  <Badge
                    text={log.severity.toUpperCase()}
                    color={log.severity === 'warning' ? 'yellow' : 'red'}
                    size="sm"
                  />
                </div>
              ))}
            </div>
          ) : (
            <p className="rounded-xl border border-white/10 bg-black/20 p-5 text-center text-sm text-gray-500">
              Предупреждений нет
            </p>
          )}
        </section>
      </div>

      <FileFormatDistribution formats={analytics?.fileFormats ?? []} />

      <div className="grid gap-4 lg:grid-cols-3">
        <StatsGroup title="Роли и доступ">
          <StatsLine label="USER" value={stats.users.user} />
          <StatsLine label="ADMIN" value={stats.users.admin} />
          {actorRole === 'superadmin' && (
            <StatsLine label="SUPERADMIN" value={stats.users.superadmin} />
          )}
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

function AnalyticsFact({
  label,
  value,
  danger = false,
}: {
  label: string;
  value: string | number;
  danger?: boolean;
}) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-2.5">
      <p className="text-[10px] uppercase tracking-wide text-gray-500">{label}</p>
      <p className={`mt-1 text-sm font-bold ${danger ? 'text-red-400' : 'text-gray-100'}`}>
        {value}
      </p>
    </div>
  );
}

function RoleDistribution({
  stats,
  showSuperadmin,
}: {
  stats: AdminStats;
  showSuperadmin: boolean;
}) {
  const total = Math.max(
    1,
    stats.users.user + stats.users.admin + (showSuperadmin ? stats.users.superadmin : 0),
  );
  const userEnd = (stats.users.user / total) * 100;
  const adminEnd = userEnd + (stats.users.admin / total) * 100;
  const background = `conic-gradient(#3b82f6 0 ${userEnd}%, #8b5cf6 ${userEnd}% ${adminEnd}%, #f59e0b ${adminEnd}% 100%)`;
  return (
    <section className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-5">
      <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Доступ</p>
      <h3 className="mt-1 font-bold text-white">Распределение ролей</h3>
      <div className="mt-5 flex items-center gap-5">
        <div
          className="grid size-32 shrink-0 place-items-center rounded-full"
          style={{ background }}
          aria-label={`Всего пользователей: ${stats.users.total}`}
        >
          <div className="grid size-20 place-items-center rounded-full bg-slate-950 text-center">
            <span className="text-2xl font-bold text-white">{stats.users.total}</span>
          </div>
        </div>
        <div className="grid flex-1 gap-2 text-sm">
          <RoleLegend color="bg-blue-500" label="USER" value={stats.users.user} />
          <RoleLegend color="bg-violet-500" label="ADMIN" value={stats.users.admin} />
          {showSuperadmin && (
            <RoleLegend color="bg-amber-500" label="SUPERADMIN" value={stats.users.superadmin} />
          )}
        </div>
      </div>
    </section>
  );
}

function FileFormatDistribution({ formats }: { formats: AdminAnalytics['fileFormats'] }) {
  const maximum = Math.max(1, ...formats.map((item) => item.files));
  return (
    <section className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-5">
      <p className="text-xs uppercase tracking-[0.16em] text-gray-500">Хранилище</p>
      <h3 className="mt-1 font-bold text-white">Популярные форматы файлов</h3>
      {formats.length ? (
        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          {formats.map((item) => (
            <div key={item.format} className="rounded-xl border border-white/10 bg-black/20 p-3">
              <div className="flex items-center justify-between gap-3 text-sm">
                <strong className="truncate text-gray-100">{item.format}</strong>
                <span className="shrink-0 text-gray-400">{item.files}</span>
              </div>
              <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full bg-blue-500"
                  style={{ width: `${Math.max(4, (item.files / maximum) * 100)}%` }}
                />
              </div>
              <p className="mt-2 text-[11px] text-gray-500">{formatBytes(item.sizeBytes)}</p>
            </div>
          ))}
        </div>
      ) : (
        <p className="mt-4 text-sm text-gray-500">Файлы пока отсутствуют</p>
      )}
    </section>
  );
}

function RoleLegend({ color, label, value }: { color: string; label: string; value: number }) {
  return (
    <div className="flex items-center gap-2">
      <span className={`size-2.5 rounded-full ${color}`} />
      <span className="flex-1 text-gray-400">{label}</span>
      <strong className="text-white">{value}</strong>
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

function UsersTable({
  users,
  isLoading,
  actorRole,
  actorId,
  onLog,
  onFiles,
  onAction,
  onDelete,
  onAccess,
  permissions,
}: {
  users: AdminUser[];
  isLoading: boolean;
  actorRole: 'admin' | 'superadmin';
  actorId: string;
  onLog: (user: AdminUser) => void;
  onFiles: (user: AdminUser) => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
  onDelete: (user: AdminUser) => void;
  onAccess: (user: AdminUser) => void;
  permissions: AdminActionAccess;
}) {
  if (isLoading)
    return <p className="py-10 text-center text-sm text-gray-400">Загрузка пользователей…</p>;
  if (!users.length)
    return <p className="py-10 text-center text-sm text-gray-500">Пользователи не найдены</p>;
  return (
    <>
      <div className="hidden overflow-x-auto rounded-2xl border border-slate-700 bg-slate-950/60 lg:block">
        <table className="w-full min-w-[1050px] border-collapse text-left text-sm">
          <thead className="border-b border-white/10 bg-black/20 text-xs uppercase tracking-wide text-gray-500">
            <tr>
              <th className="px-4 py-3">Пользователь</th>
              <th className="px-4 py-3">Доступ</th>
              <th className="px-4 py-3">Последний вход</th>
              <th className="px-4 py-3">Лимиты</th>
              <th className="px-4 py-3 text-right">Действия</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-white/10">
            {users.map((user) => (
              <UserTableRow
                key={user.id}
                user={user}
                actorRole={actorRole}
                actorId={actorId}
                onLog={onLog}
                onFiles={onFiles}
                onAction={onAction}
                onDelete={onDelete}
                onAccess={onAccess}
                permissions={permissions}
              />
            ))}
          </tbody>
        </table>
      </div>
      <div className="grid gap-3 lg:hidden">
        {users.map((user) => (
          <UserRow
            key={user.id}
            user={user}
            actorRole={actorRole}
            actorId={actorId}
            onLog={onLog}
            onFiles={onFiles}
            onAction={onAction}
            onDelete={onDelete}
            onAccess={onAccess}
            permissions={permissions}
          />
        ))}
      </div>
    </>
  );
}

function UserTableRow({
  user,
  actorRole,
  actorId,
  onLog,
  onFiles,
  onAction,
  onDelete,
  onAccess,
  permissions,
}: Parameters<typeof UserRow>[0]) {
  const protectedUser = user.role === 'superadmin';
  const manageableTarget = !protectedUser && user.id !== actorId;
  const canManageRoles =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_manage_roles);
  const canManageQuotas =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_manage_quotas);
  const canBan = manageableTarget && (actorRole === 'superadmin' || permissions.admin_ban_users);
  const canDelete =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_delete_users);
  const changeRole = (role: string) => {
    if (role === 'user' || role === 'admin')
      void onAction(() => setAdminUserRole(user.id, role), 'Роль пользователя изменена.');
  };
  const ban = () => {
    const reason = window.prompt('Причина блокировки:')?.trim();
    if (!reason) return;
    const days = Number(window.prompt('Количество дней блокировки:', '30'));
    if (!Number.isFinite(days) || days < 1) return toast.error('Укажите корректный срок.');
    void onAction(() => banAdminUser(user.id, reason, days), 'Пользователь заблокирован.');
  };
  return (
    <tr className="align-middle transition-colors hover:bg-white/[0.03]">
      <td className="max-w-[280px] px-4 py-4">
        <p className="truncate font-semibold text-white" title={user.email}>
          {user.email}
        </p>
        <p className="mt-1 truncate text-[11px] text-gray-600" title={user.id}>
          {user.id}
        </p>
      </td>
      <td className="px-4 py-4">
        <div className="flex items-center gap-2">
          {canManageRoles ? (
            <Select
              value={user.role}
              onChange={(event) => changeRole(event.target.value)}
              options={[
                { value: 'user', label: 'USER' },
                { value: 'admin', label: 'ADMIN' },
              ]}
            />
          ) : (
            <Badge
              text={user.role.toUpperCase()}
              color={protectedUser ? 'yellow' : user.role === 'admin' ? 'blue' : 'gray'}
              size="sm"
            />
          )}
          <Badge
            text={user.status === 'banned' ? 'БЛОК' : 'АКТИВЕН'}
            color={user.status === 'banned' ? 'red' : 'green'}
            size="sm"
          />
        </div>
      </td>
      <td className="whitespace-nowrap px-4 py-4 text-gray-300">{formatDate(user.lastSignInAt)}</td>
      <td className="px-4 py-4 text-xs text-gray-400">
        <p>
          {formatBytes(user.materialStorageLimitBytes)} · файл {formatBytes(user.maxFileSizeBytes)}
        </p>
        <p className="mt-1">{user.monthlyConversionLimit} конвертаций/мес.</p>
      </td>
      <td className="px-4 py-4">
        <div className="flex justify-end gap-2">
          {actorRole === 'superadmin' && !protectedUser && (
            <Button size="sm" variant="ghost" icon={<FaKey />} onClick={() => onAccess(user)}>
              Доступы
            </Button>
          )}
          {canManageQuotas && <QuotaEditor user={user} onAction={onAction} />}
          <Button size="sm" variant="ghost" icon={<FaBookOpen />} onClick={() => onLog(user)}>
            Журнал
          </Button>
          <Button size="sm" variant="ghost" icon={<FaFolderOpen />} onClick={() => onFiles(user)}>
            Материалы
          </Button>
          {canBan &&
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
              <Button
                size="sm"
                variant="dangerOutline"
                icon={<FaBan />}
                onClick={ban}
                aria-label="Заблокировать пользователя"
              />
            ))}
          {canDelete && (
            <Button
              size="sm"
              variant="danger"
              icon={<FaTrash />}
              onClick={() => onDelete(user)}
              aria-label="Удалить пользователя"
            />
          )}
        </div>
      </td>
    </tr>
  );
}

function UserRow({
  user,
  actorRole,
  actorId,
  onLog,
  onFiles,
  onAction,
  onDelete,
  onAccess,
  permissions,
}: {
  user: AdminUser;
  actorRole: 'admin' | 'superadmin';
  actorId: string;
  onLog: (user: AdminUser) => void;
  onFiles: (user: AdminUser) => void;
  onAction: (action: () => Promise<unknown>, success: string) => Promise<boolean>;
  onDelete: (user: AdminUser) => void;
  onAccess: (user: AdminUser) => void;
  permissions: AdminActionAccess;
}) {
  const protectedUser = user.role === 'superadmin';
  const manageableTarget = !protectedUser && user.id !== actorId;
  const canManageRoles =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_manage_roles);
  const canManageQuotas =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_manage_quotas);
  const canBan = manageableTarget && (actorRole === 'superadmin' || permissions.admin_ban_users);
  const canDelete =
    manageableTarget && (actorRole === 'superadmin' || permissions.admin_delete_users);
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
          {canManageRoles ? (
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
            <Button size="sm" variant="ghost" icon={<FaKey />} onClick={() => onAccess(user)}>
              Доступы
            </Button>
          )}
          {canManageQuotas && <QuotaEditor user={user} onAction={onAction} />}
          <Button size="sm" variant="ghost" icon={<FaBookOpen />} onClick={() => onLog(user)}>
            Открыть журнал
          </Button>
          {!protectedUser && (actorRole === 'superadmin' || user.role === 'user') && (
            <Button size="sm" variant="ghost" icon={<FaFolderOpen />} onClick={() => onFiles(user)}>
              Просмотреть материалы
            </Button>
          )}
          {canBan &&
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
          {canDelete && (
            <Button size="sm" variant="danger" icon={<FaTrash />} onClick={() => onDelete(user)}>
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
  users,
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
  users: AdminUser[];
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
  const [selectedLogId, setSelectedLogId] = useState<number | null>(null);
  const pageSize = 10;
  const userEmails = useMemo(() => new Map(users.map((user) => [user.id, user.email])), [users]);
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
      const searchable = `${eventLabel(log.event_type)} ${log.event_type} ${resolveAuditEmail(
        log,
        userEmails,
      )} ${JSON.stringify(log.details)}`.toLowerCase();
      return (
        (!normalizedQuery || searchable.includes(normalizedQuery)) &&
        (eventFilter === 'all' || log.event_type === eventFilter) &&
        (severityFilter === 'all' || log.severity === severityFilter) &&
        (from === null || createdAt >= from) &&
        (to === null || createdAt <= to)
      );
    });
  }, [scopedLogs, query, eventFilter, severityFilter, dateFrom, dateTo, userEmails]);

  const pageCount = Math.max(1, Math.ceil(filteredLogs.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const visibleLogs = filteredLogs.slice((currentPage - 1) * pageSize, currentPage * pageSize);
  const selectedLog = visibleLogs.find((log) => log.id === selectedLogId) ?? null;
  const severityCounts = useMemo(
    () => ({
      total: scopedLogs.length,
      info: scopedLogs.filter((log) => log.severity === 'info').length,
      warning: scopedLogs.filter((log) => log.severity === 'warning').length,
      errors: scopedLogs.filter((log) => log.severity === 'error' || log.severity === 'critical')
        .length,
    }),
    [scopedLogs],
  );
  const updateFilter = (setter: (value: string) => void, value: string) => {
    setter(value);
    setPage(1);
    setSelectedLogId(null);
  };
  const clearFilters = () => {
    setQuery('');
    setEventFilter('all');
    setSeverityFilter('all');
    setDateFrom('');
    setDateTo('');
    setPage(1);
    setSelectedLogId(null);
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
      format === 'json'
        ? JSON.stringify(filteredLogs, null, 2)
        : auditLogsToCsv(filteredLogs, userEmails);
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
      <div className="grid grid-cols-2 gap-3 border-b border-white/10 p-4 lg:grid-cols-4">
        <AuditMetric label="Всего событий" value={severityCounts.total} color="blue" />
        <AuditMetric label="Информация" value={severityCounts.info} color="gray" />
        <AuditMetric label="Предупреждения" value={severityCounts.warning} color="yellow" />
        <AuditMetric label="Ошибки и критические" value={severityCounts.errors} color="red" />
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
          <div className="p-3 sm:p-4">
            <div className="overflow-x-auto rounded-xl border border-white/10">
              <table className="w-full min-w-[760px] border-collapse text-left text-sm">
                <thead className="bg-black/30 text-xs uppercase tracking-wide text-gray-500">
                  <tr>
                    <th className="px-4 py-3">Событие</th>
                    <th className="px-4 py-3">Дата</th>
                    <th className="px-4 py-3">Пользователь</th>
                    <th className="px-4 py-3">Важность</th>
                    <th className="px-4 py-3 text-right">Детали</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/10">
                  {visibleLogs.map((log) => {
                    const active = selectedLog?.id === log.id;
                    const unread = Boolean(
                      notificationMode && lastReadAt && log.created_at > lastReadAt,
                    );

                    return (
                      <Fragment key={log.id}>
                        <AuditTableRow
                          log={log}
                          userEmail={resolveAuditEmail(log, userEmails)}
                          active={active}
                          unread={unread}
                          onClick={() => setSelectedLogId(active ? null : log.id)}
                        />
                        {active && (
                          <tr className="bg-black/10">
                            <td colSpan={5} className="p-3 sm:p-4">
                              <AuditRow log={log} unread={unread} />
                            </td>
                          </tr>
                        )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
          {pageCount > 1 && (
            <div className="flex items-center justify-center gap-3 border-t border-white/10 p-4">
              <Button
                size="sm"
                variant="secondary"
                disabled={currentPage === 1}
                onClick={() => {
                  setPage((value) => Math.max(1, value - 1));
                  setSelectedLogId(null);
                }}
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
                onClick={() => {
                  setPage((value) => Math.min(pageCount, value + 1));
                  setSelectedLogId(null);
                }}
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

function AuditMetric({
  label,
  value,
  color,
}: {
  label: string;
  value: number;
  color: 'blue' | 'gray' | 'yellow' | 'red';
}) {
  const colors = {
    blue: 'text-blue-300',
    gray: 'text-gray-300',
    yellow: 'text-amber-300',
    red: 'text-red-300',
  };
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 px-3 py-3">
      <p className="text-[10px] uppercase tracking-wide text-gray-600">{label}</p>
      <p className={`mt-1 text-xl font-bold ${colors[color]}`}>{value}</p>
    </div>
  );
}

function AuditTableRow({
  log,
  userEmail,
  active,
  unread,
  onClick,
}: {
  log: AuditLog;
  userEmail: string;
  active: boolean;
  unread: boolean;
  onClick: () => void;
}) {
  const severityColor = {
    info: 'bg-slate-500',
    warning: 'bg-amber-400',
    error: 'bg-red-400',
    critical: 'bg-red-600',
  }[log.severity];
  return (
    <tr className={active ? 'bg-blue-500/10' : 'transition-colors hover:bg-white/[0.03]'}>
      <td className="px-4 py-3">
        <div className="flex items-center gap-2">
          <span className={`size-2 shrink-0 rounded-full ${severityColor}`} />
          <span className="font-semibold text-gray-200">{eventLabel(log.event_type)}</span>
          {(log.notification_repeat_count ?? 1) > 1 && (
            <Badge text={`×${log.notification_repeat_count}`} color="yellow" size="sm" />
          )}
          {unread && <Badge text="НОВОЕ" color="blue" size="sm" />}
        </div>
      </td>
      <td className="whitespace-nowrap px-4 py-3 text-gray-400">{formatDate(log.created_at)}</td>
      <td className="max-w-[260px] truncate px-4 py-3 text-gray-400" title={userEmail}>
        {userEmail}
      </td>
      <td className="px-4 py-3">
        <Badge
          text={log.severity.toUpperCase()}
          color={log.severity === 'info' ? 'gray' : log.severity === 'warning' ? 'yellow' : 'red'}
          size="sm"
        />
      </td>
      <td className="px-4 py-3 text-right">
        <Button size="sm" variant="ghost" onClick={onClick}>
          {active ? 'Скрыть' : 'Открыть'}
        </Button>
      </td>
    </tr>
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
            {(log.notification_repeat_count ?? 1) > 1 && (
              <Badge
                text={`Повторено ${log.notification_repeat_count} раз`}
                color="yellow"
                size="sm"
              />
            )}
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

function auditLogsToCsv(logs: AuditLog[], userEmails: Map<string, string>) {
  const header = ['Дата', 'Событие', 'Важность', 'Инициатор', 'Пользователь', 'Детали'];
  const rows = logs.map((log) => [
    formatDate(log.created_at),
    eventLabel(log.event_type),
    log.severity.toUpperCase(),
    resolveAuditEmail(log, userEmails),
    resolveAuditTargetEmail(log, userEmails),
    JSON.stringify(log.details),
  ]);
  return `\uFEFF${[header, ...rows]
    .map((row) => row.map((value) => `"${String(value).replaceAll('"', '""')}"`).join(';'))
    .join('\r\n')}`;
}

function resolveAuditEmail(log: AuditLog, userEmails: Map<string, string>) {
  if (log.actor_id) {
    const actorEmail = userEmails.get(log.actor_id);
    if (actorEmail) return actorEmail;
  }

  const emailKeys = ['actor_email', 'email', 'login_or_email', 'target_email', 'user_email'];
  for (const key of emailKeys) {
    const value = log.details?.[key];
    if (typeof value === 'string' && value.includes('@')) return value;
  }

  if (log.target_user_id) {
    return userEmails.get(log.target_user_id) ?? 'Неизвестный пользователь';
  }

  return log.actor_id ? 'Неизвестный пользователь' : 'система';
}

function resolveAuditTargetEmail(log: AuditLog, userEmails: Map<string, string>) {
  const targetEmail = log.details?.target_email;
  if (typeof targetEmail === 'string' && targetEmail.includes('@')) return targetEmail;
  if (!log.target_user_id) return '';
  return userEmails.get(log.target_user_id) ?? 'Неизвестный пользователь';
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
    'user.feature_access_changed': 'Изменение персональных доступов',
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
