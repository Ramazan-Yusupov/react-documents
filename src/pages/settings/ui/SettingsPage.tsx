import { useEffect, useRef, useState } from 'react';

import {
  createFullBackup,
  createPeriodBackup,
  deleteCloudBackup,
  downloadCloudBackup,
  inspectFullBackup,
  listCloudBackups,
  restore,
  restoreFullBackup,
  snapshot,
  uploadCloudBackup,
  validateBackup,
  type CloudBackup,
  type InspectedBackup,
  type BackupRestoreMode,
  type BackupSelection,
} from '@/features/backup';
import { useAccount, useUserRole } from '@/features/account';
import {
  ADMIN_NOTIFICATIONS_CHANGED,
  ADMIN_NOTIFICATIONS_KEY,
  setPersonalAdminCode,
  verifyAdminPassword,
} from '@/features/admin';
import { useProgressStore } from '@/entities/progress';
import { usePlanStore } from '@/entities/plan';
import { syncPlanMaterialFiles } from '@/features/material-files';
import { supabase } from '@/shared/config/supabase';
import { addDays, diffDays, parseISODate, toISODate, todayISO } from '@/shared/lib/date';
import { Button, Card, Input, Modal, Select, Typography, toast } from '@/shared/ui';

const MONTHS = [
  'Январь',
  'Февраль',
  'Март',
  'Апрель',
  'Май',
  'Июнь',
  'Июль',
  'Август',
  'Сентябрь',
  'Октябрь',
  'Ноябрь',
  'Декабрь',
] as const;

type BackupScope = 'day' | 'month' | 'full';

function download(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  URL.revokeObjectURL(url);
}

function formatBytes(bytes: number) {
  const units = ['Б', 'КБ', 'МБ', 'ГБ'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ${units[unit]}`;
}

export function SettingsPage() {
  const account = useAccount();
  const access = useUserRole();
  const calendarStartDate =
    usePlanStore((state) => state.calendarStartDate) ?? `${todayISO().slice(0, 4)}-01-01`;
  const totalDays = usePlanStore((state) => state.template.days.length);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [inspected, setInspected] = useState<InspectedBackup | null>(null);
  const [legacyBackup, setLegacyBackup] = useState<unknown>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');
  const [importMode, setImportMode] = useState<BackupRestoreMode>('replace');
  const [importPassword, setImportPassword] = useState('');
  const [cloudBackups, setCloudBackups] = useState<CloudBackup[]>([]);
  const [cloudLoading, setCloudLoading] = useState(false);
  const [adminCodeOpen, setAdminCodeOpen] = useState(false);
  const [adminCodeStage, setAdminCodeStage] = useState<'password' | 'code'>('password');
  const [adminPassword, setAdminPassword] = useState('');
  const [adminSetupToken, setAdminSetupToken] = useState('');
  const [adminCode, setAdminCode] = useState('');
  const [adminCodeConfirm, setAdminCodeConfirm] = useState('');
  const [backupOpen, setBackupOpen] = useState(false);
  const [backupScope, setBackupScope] = useState<BackupScope>('month');
  const [backupDate, setBackupDate] = useState(() => todayISO());
  const [adminNotificationsEnabled, setAdminNotificationsEnabled] = useState(
    () =>
      typeof Notification !== 'undefined' &&
      Notification.permission === 'granted' &&
      localStorage.getItem(ADMIN_NOTIFICATIONS_KEY) === '1',
  );

  const isAdministrator = access.role === 'admin' || access.role === 'superadmin';
  const calendarEndDate = addDays(calendarStartDate, Math.max(0, totalDays - 1));
  const safeBackupDate = clampDate(backupDate, calendarStartDate, calendarEndDate);
  const backupDescriptor = getBackupDescriptor(
    backupScope,
    safeBackupDate,
    calendarStartDate,
    calendarEndDate,
  );

  function closeAdminCode() {
    setAdminCodeOpen(false);
    setAdminCodeStage('password');
    setAdminPassword('');
    setAdminSetupToken('');
    setAdminCode('');
    setAdminCodeConfirm('');
  }

  async function confirmAdminPassword() {
    setBusy(true);
    try {
      const result = await verifyAdminPassword(adminPassword);
      setAdminSetupToken(result.setupToken);
      setAdminPassword('');
      setAdminCodeStage('code');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось подтвердить пароль.');
    } finally {
      setBusy(false);
    }
  }

  async function saveAdminCode() {
    if (adminCode !== adminCodeConfirm) {
      toast.error('Коды не совпадают.');
      return;
    }
    setBusy(true);
    try {
      await setPersonalAdminCode(adminSetupToken, adminCode);
      toast.success('Персональный код администратора сохранён.');
      closeAdminCode();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сохранить код.');
    } finally {
      setBusy(false);
    }
  }

  async function toggleAdminNotifications() {
    if (typeof Notification === 'undefined') {
      toast.error('Этот браузер не поддерживает системные уведомления.');
      return;
    }
    if (adminNotificationsEnabled) {
      localStorage.removeItem(ADMIN_NOTIFICATIONS_KEY);
      setAdminNotificationsEnabled(false);
      window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_CHANGED));
      toast.success('Уведомления журнала отключены на этом устройстве.');
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      toast.error('Браузер не разрешил уведомления. Проверьте разрешения сайта.');
      return;
    }
    localStorage.setItem(ADMIN_NOTIFICATIONS_KEY, '1');
    setAdminNotificationsEnabled(true);
    window.dispatchEvent(new Event(ADMIN_NOTIFICATIONS_CHANGED));
    toast.success('Предупреждения журнала включены на этом устройстве.');
  }

  async function refreshCloudBackups() {
    if (!account) {
      setCloudBackups([]);
      return;
    }
    setCloudLoading(true);
    try {
      setCloudBackups(await listCloudBackups());
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось загрузить облачные копии.');
    } finally {
      setCloudLoading(false);
    }
  }

  useEffect(() => {
    if (!account) return;
    let active = true;
    void listCloudBackups()
      .then((backups) => {
        if (active) setCloudBackups(backups);
      })
      .catch((error: unknown) => {
        if (active) {
          toast.error(
            error instanceof Error ? error.message : 'Не удалось загрузить облачные копии.',
          );
        }
      });
    return () => {
      active = false;
    };
  }, [account]);

  async function recordBackupEvent(kind: 'export' | 'import', details: Record<string, unknown>) {
    if (!supabase || !account) return;
    await supabase.functions.invoke('email-login', {
      body: { action: 'record-backup-event', kind, details },
    });
  }

  function handleJsonExport() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    download(blob, `documents-backup-${new Date().toISOString().slice(0, 10)}.json`);
    void recordBackupEvent('export', {
      format: 'json',
      files: 0,
    });
    toast.success('JSON-копия создана. Прикреплённые файлы в неё не входят.');
  }

  async function createSelectedBackup() {
    const selection = backupDescriptor.selection;
    return selection
      ? createPeriodBackup(selection, (completed, total) =>
          setProgress(`Добавление файлов: ${completed} из ${total}`),
        )
      : createFullBackup((completed, total) =>
          setProgress(`Добавление файлов: ${completed} из ${total}`),
        );
  }

  async function handleFullExport() {
    setBusy(true);
    setProgress('Подготовка архива…');
    try {
      const { blob, summary } = await createSelectedBackup();
      download(blob, backupDescriptor.fileName);
      void recordBackupEvent('export', {
        format: 'zip',
        scope: backupScope,
        period: backupDescriptor.label,
        files: summary.files,
        file_bytes: summary.fileBytes,
        materials: summary.materials,
      });
      toast.success(`Архив создан: ${summary.files} файлов.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось создать полную копию.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  async function handleCloudExport() {
    if (!account) return;
    setBusy(true);
    setProgress('Подготовка облачной копии…');
    try {
      const { blob, summary } = await createSelectedBackup();
      const backup = await uploadCloudBackup(account.id, blob, summary, backupDescriptor.fileName);
      setCloudBackups((current) => [backup, ...current]);
      void recordBackupEvent('export', {
        destination: 'cloud',
        format: 'zip',
        scope: backupScope,
        period: backupDescriptor.label,
        files: summary.files,
        file_bytes: summary.fileBytes,
        archive_bytes: blob.size,
        materials: summary.materials,
      });
      toast.success('Облачная резервная копия создана.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сохранить облачную копию.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  async function openCloudBackup(backup: CloudBackup) {
    setBusy(true);
    setProgress('Загрузка облачной копии…');
    try {
      const result = await inspectFullBackup(await downloadCloudBackup(backup));
      setInspected(result);
      setImportMode(result.isPeriod ? 'merge' : 'replace');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось открыть облачную копию.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  async function downloadStoredBackup(backup: CloudBackup) {
    setBusy(true);
    try {
      const file = await downloadCloudBackup(backup);
      download(file, backup.fileName);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось скачать облачную копию.');
    } finally {
      setBusy(false);
    }
  }

  async function removeCloudBackup(backup: CloudBackup) {
    if (!window.confirm(`Удалить резервную копию от ${formatDate(backup.createdAt)}?`)) return;
    setBusy(true);
    try {
      await deleteCloudBackup(backup);
      setCloudBackups((current) => current.filter((item) => item.id !== backup.id));
      toast.success('Облачная копия удалена.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить облачную копию.');
    } finally {
      setBusy(false);
    }
  }

  async function handleImport(file?: File) {
    if (!file) return;
    setBusy(true);
    setProgress('Проверка резервной копии…');
    try {
      if (file.name.toLowerCase().endsWith('.json')) {
        const parsed: unknown = JSON.parse(await file.text());
        if (!validateBackup(parsed)) throw new Error('Некорректная JSON-копия.');
        setLegacyBackup(parsed);
      } else {
        const result = await inspectFullBackup(file);
        setInspected(result);
        setImportMode(result.isPeriod ? 'merge' : 'replace');
      }
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось прочитать файл.');
    } finally {
      setBusy(false);
      setProgress('');
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  }

  function closeImport() {
    if (busy) return;
    setInspected(null);
    setLegacyBackup(null);
    setImportMode('replace');
    setImportPassword('');
  }

  async function confirmImport() {
    setBusy(true);
    try {
      const replacesData = !inspected || importMode === 'replace';
      if (account && replacesData) {
        if (!supabase || !importPassword) throw new Error('Введите текущий пароль.');
        const { data, error } = await supabase.functions.invoke('email-login', {
          body: { action: 'authorize-backup-restore', password: importPassword },
        });
        if (error || data?.error) {
          throw new Error(data?.error || error?.message || 'Не удалось подтвердить пароль.');
        }
      }
      if (inspected) {
        await restoreFullBackup(
          inspected,
          (completed, total) => setProgress(`Восстановление файлов: ${completed} из ${total}`),
          importMode,
        );
        if (account && inspected.summary.files > 0) {
          setProgress('Загрузка восстановленных файлов в облачное хранилище…');
          await syncPlanMaterialFiles(account.id, usePlanStore.getState());
        }
      } else if (validateBackup(legacyBackup)) {
        restore(legacyBackup);
      } else {
        throw new Error('Резервная копия больше недоступна.');
      }
      toast.success('Данные успешно восстановлены.');
      void recordBackupEvent('import', {
        format: inspected ? 'zip' : 'json',
        mode: inspected ? importMode : 'replace',
        files: inspected?.summary.files ?? 0,
        file_bytes: inspected?.summary.fileBytes ?? 0,
        materials: inspected?.summary.materials ?? null,
      });
      setInspected(null);
      setLegacyBackup(null);
      setImportMode('replace');
      setImportPassword('');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось восстановить данные.');
    } finally {
      setBusy(false);
      setProgress('');
    }
  }

  function closeReset() {
    if (busy) return;
    setResetOpen(false);
    setResetPassword('');
  }

  async function resetCalendar() {
    if (!supabase || !resetPassword) return;
    setBusy(true);
    try {
      const { data, error } = await supabase.functions.invoke('email-login', {
        body: { action: 'authorize-calendar-reset', password: resetPassword },
      });
      if (error || data?.error) {
        throw new Error(data?.error || error?.message || 'Не удалось подтвердить пароль.');
      }
      useProgressStore.getState().reset();
      setResetOpen(false);
      setResetPassword('');
      toast.success('Календарь и статусы выполнения сброшены.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось сбросить календарь.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex min-w-0 flex-col gap-4 sm:gap-6">
      <header className="flex flex-col gap-1">
        <Typography as="h2" align="start">
          Настройки
        </Typography>
        <Typography align="start" tone="muted">
          Управление данными приложения
        </Typography>
      </header>

      <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
        <Card title="Резервная копия" classNameMain="order-1">
          <Typography align="start" tone="muted" className="text-sm">
            Сохраняйте один день, месяц или весь план в ZIP-архив с проверкой целостности файлов.
          </Typography>
          <Button variant="primary" fullWidth disabled={busy} onClick={() => setBackupOpen(true)}>
            Открыть резервные копии
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            className="hidden"
            onChange={(event) => void handleImport(event.target.files?.[0])}
          />
          {progress && (
            <Typography align="start" tone="muted" className="text-xs">
              {progress}
            </Typography>
          )}
          <Typography align="start" tone="muted" className="text-xs">
            Архивация не удаляет материалы. Очистка периода будет отдельным защищённым действием.
          </Typography>
        </Card>

        <Card title="О приложении" classNameMain="order-4">
          <div className="flex justify-between gap-3">
            <Typography align="start" tone="muted">
              Приложение
            </Typography>
            <Typography>Документы</Typography>
          </div>
          <div className="flex justify-between gap-3">
            <Typography align="start" tone="muted">
              Хранение
            </Typography>
            <Typography>Браузер и аккаунт</Typography>
          </div>
        </Card>

        {isAdministrator && (
          <Card title="Доступ администратора" classNameMain="order-3">
            <Typography align="start" tone="muted" className="text-sm">
              Админ-панель скрыта до ввода персонального кода в общем поиске. Код задаётся только
              после подтверждения текущего пароля.
            </Typography>
            <Button
              variant="secondary"
              fullWidth
              onClick={() => {
                setAdminCodeStage('password');
                setAdminCodeOpen(true);
              }}
            >
              Выдать или заменить код
            </Button>
            <div className="border-t border-white/10 pt-3">
              <Typography align="start" tone="muted" className="mb-3 text-xs">
                Показывать системное уведомление при событиях WARNING, ERROR и CRITICAL. Уведомление
                не открывает админ-панель автоматически.
              </Typography>
              <Button
                variant={adminNotificationsEnabled ? 'dangerOutline' : 'secondary'}
                fullWidth
                onClick={() => void toggleAdminNotifications()}
              >
                {adminNotificationsEnabled
                  ? 'Отключить уведомления журнала'
                  : 'Разрешить уведомления журнала'}
              </Button>
            </div>
          </Card>
        )}

        {account && (
          <Card
            title="Сброс календаря"
            classNameMain="order-3"
            border="1px"
            borderColor="rgba(239, 68, 68, 0.3)"
          >
            <Typography align="start" tone="muted" className="text-sm">
              Очищает даты выполнения, частичный прогресс и активность календаря. Карточки,
              материалы, заметки и файлы сохраняются.
            </Typography>
            <Button variant="danger" fullWidth disabled={busy} onClick={() => setResetOpen(true)}>
              Сбросить календарь
            </Button>
          </Card>
        )}
        {account && (
          <Card title="Облачные резервные копии" classNameMain="order-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <Typography align="start" tone="muted" className="text-sm">
                {cloudBackups.length} из 10 копий ·{' '}
                {formatBytes(cloudBackups.reduce((total, backup) => total + backup.sizeBytes, 0))} ·
                входит в общий лимит аккаунта
              </Typography>
              <Button
                size="sm"
                variant="ghost"
                disabled={cloudLoading || busy}
                onClick={() => void refreshCloudBackups()}
              >
                {cloudLoading ? 'Обновление…' : 'Обновить'}
              </Button>
            </div>
            {cloudBackups.length === 0 ? (
              <Typography align="start" tone="muted" className="text-sm">
                Облачных копий пока нет.
              </Typography>
            ) : (
              <div className="scrollbar-styled grid max-h-65 gap-3 overflow-y-auto overscroll-contain pr-2">
                {cloudBackups.map((backup) => (
                  <div
                    key={backup.id}
                    className="grid gap-3 rounded-xl border border-slate-700 bg-slate-950/50 p-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center"
                  >
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-white">{backup.fileName}</p>
                      <p className="mt-1 text-xs text-slate-400">
                        {formatDate(backup.createdAt)} · {formatBytes(backup.sizeBytes)} ·{' '}
                        {backup.filesCount} файлов · {backup.materialsCount} материалов
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() => void openCloudBackup(backup)}
                      >
                        Восстановить
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => void downloadStoredBackup(backup)}
                      >
                        Скачать
                      </Button>
                      <Button
                        size="sm"
                        variant="dangerOutline"
                        disabled={busy}
                        onClick={() => void removeCloudBackup(backup)}
                      >
                        Удалить
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </Card>
        )}
      </div>

      <Modal
        open={backupOpen}
        onClose={() => {
          if (!busy) setBackupOpen(false);
        }}
        title="Резервные копии"
        size="lg"
        closeOnBackdrop={!busy}
      >
        <div className="grid gap-5 lg:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <section className="grid content-start gap-3">
            <div>
              <p className="font-semibold text-white">Действия</p>
              <p className="mt-1 text-xs text-slate-400">
                В ZIP войдут данные и все прикреплённые файлы выбранного периода.
              </p>
            </div>
            <div className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3">
              <p className="text-xs text-blue-200">Будет создан</p>
              <p className="mt-1 break-all font-semibold text-white">{backupDescriptor.fileName}</p>
              <p className="mt-1 text-xs text-slate-400">{backupDescriptor.label}</p>
            </div>
            <Button
              variant="primary"
              fullWidth
              disabled={busy}
              onClick={() => void handleFullExport()}
            >
              Скачать ZIP на устройство
            </Button>
            {account && (
              <Button
                variant="secondary"
                fullWidth
                disabled={busy || cloudBackups.length >= 10}
                onClick={() => void handleCloudExport()}
              >
                Сохранить ZIP в облако
              </Button>
            )}
            <Button variant="secondary" fullWidth disabled={busy} onClick={handleJsonExport}>
              Экспортировать все данные JSON
            </Button>
            <Button fullWidth disabled={busy} onClick={() => fileInputRef.current?.click()}>
              Импортировать резервную копию
            </Button>
            {progress && <p className="text-xs text-slate-400">{progress}</p>}
            <p className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-100">
              Архив сначала создаётся и проверяется. Данные из плана на этом этапе не удаляются.
            </p>
          </section>

          <section className="grid content-start gap-3 rounded-xl border border-white/10 bg-black/20 p-3">
            <div>
              <p className="font-semibold text-white">Выбор периода</p>
              <p className="mt-1 text-xs text-slate-400">
                Календарь ограничен датами текущего плана.
              </p>
            </div>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  ['day', 'Один день'],
                  ['month', 'Весь месяц'],
                  ['full', 'Весь план'],
                ] as const
              ).map(([scope, label]) => (
                <Button
                  key={scope}
                  size="sm"
                  variant={backupScope === scope ? 'primary' : 'ghost'}
                  onClick={() => setBackupScope(scope)}
                >
                  {label}
                </Button>
              ))}
            </div>
            <BackupCalendar
              selected={safeBackupDate}
              min={calendarStartDate}
              max={calendarEndDate}
              disabled={backupScope === 'full'}
              onChange={setBackupDate}
            />
          </section>
        </div>
      </Modal>

      <Modal
        open={Boolean(inspected || legacyBackup)}
        onClose={closeImport}
        title="Подтверждение восстановления"
        closeOnBackdrop={!busy}
      >
        <div className="grid gap-4">
          {inspected ? (
            <>
              {inspected.isPeriod && (
                <p className="rounded-xl border border-blue-500/30 bg-blue-500/10 p-3 text-sm text-blue-100">
                  Это архив выбранного периода. Для него безопасное объединение выбрано по
                  умолчанию.
                </p>
              )}
              <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
                <Summary label="Дней" value={inspected.summary.days} />
                <Summary label="Карточек" value={inspected.summary.cards} />
                <Summary label="Материалов" value={inspected.summary.materials} />
                <Summary label="Заметок" value={inspected.summary.notes} />
                <Summary label="Файлов" value={inspected.summary.files} />
                <Summary label="Размер файлов" value={formatBytes(inspected.summary.fileBytes)} />
              </div>
              <Select
                label="Способ восстановления"
                value={importMode}
                onChange={(event) => {
                  setImportMode(event.target.value as BackupRestoreMode);
                  setImportPassword('');
                }}
                options={[
                  { value: 'replace', label: 'Заменить текущие данные' },
                  { value: 'merge', label: 'Объединить без дубликатов файлов' },
                ]}
              />
            </>
          ) : (
            <p className="text-sm text-gray-400">Выбрана JSON-копия без прикреплённых файлов.</p>
          )}
          <div
            className={`rounded-xl border p-3 text-sm ${
              importMode === 'merge' && inspected
                ? 'border-blue-500/30 bg-blue-500/10 text-blue-200'
                : 'border-red-500/30 bg-red-500/10 text-red-200'
            }`}
          >
            {importMode === 'merge' && inspected
              ? 'Данные из копии будут добавлены к текущим. Одинаковые файлы по контрольной сумме не дублируются.'
              : 'Текущие карточки, материалы, заметки и статусы будут заменены данными из копии.'}
          </div>
          {account && (!inspected || importMode === 'replace') && (
            <Input
              label="Текущий пароль"
              type="password"
              autoComplete="current-password"
              value={importPassword}
              onChange={(event) => setImportPassword(event.target.value)}
              placeholder="Введите пароль аккаунта"
            />
          )}
          {progress && <p className="text-xs text-gray-400">{progress}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" disabled={busy} onClick={closeImport}>
              Отмена
            </Button>
            <Button
              variant="danger"
              disabled={
                busy ||
                (Boolean(account) && (!inspected || importMode === 'replace') && !importPassword)
              }
              onClick={() => void confirmImport()}
            >
              {busy
                ? 'Восстановление…'
                : importMode === 'merge' && inspected
                  ? 'Объединить данные'
                  : 'Заменить текущие данные'}
            </Button>
          </div>
        </div>
      </Modal>

      <Modal
        open={resetOpen}
        onClose={closeReset}
        title="Подтверждение сброса календаря"
        closeOnBackdrop={!busy}
      >
        <form
          className="grid gap-4"
          onSubmit={(event) => {
            event.preventDefault();
            void resetCalendar();
          }}
        >
          <p className="text-sm text-gray-400">
            Введите пароль текущего аккаунта. Это действие удалит только прогресс календаря и не
            затронет документы.
          </p>
          <Input
            required
            autoFocus
            label="Текущий пароль"
            type="password"
            autoComplete="current-password"
            value={resetPassword}
            onChange={(event) => setResetPassword(event.target.value)}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={closeReset}>
              Отмена
            </Button>
            <Button type="submit" variant="danger" disabled={busy || !resetPassword}>
              {busy ? 'Проверка…' : 'Подтвердить сброс'}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal
        open={adminCodeOpen}
        onClose={closeAdminCode}
        title={
          adminCodeStage === 'password'
            ? 'Подтверждение администратора'
            : 'Новый код администратора'
        }
        closeOnBackdrop={!busy}
      >
        {adminCodeStage === 'password' ? (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void confirmAdminPassword();
            }}
          >
            <p className="text-sm text-gray-400">
              Сначала подтвердите личность текущим паролем аккаунта.
            </p>
            <Input
              required
              autoFocus
              label="Текущий пароль"
              type="password"
              autoComplete="current-password"
              value={adminPassword}
              onChange={(event) => setAdminPassword(event.target.value)}
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" variant="ghost" disabled={busy} onClick={closeAdminCode}>
                Отмена
              </Button>
              <Button type="submit" disabled={busy || !adminPassword}>
                {busy ? 'Проверка…' : 'Продолжить'}
              </Button>
            </div>
          </form>
        ) : (
          <form
            className="grid gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void saveAdminCode();
            }}
          >
            <p className="text-sm text-gray-400">
              Придумайте от 6 до 12 цифр. Код хранится в базе только в виде защищённого хеша.
            </p>
            <Input
              required
              autoFocus
              label="Новый код"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={adminCode}
              onChange={(event) => setAdminCode(event.target.value.replace(/\D/g, '').slice(0, 12))}
            />
            <Input
              required
              label="Повторите код"
              type="password"
              inputMode="numeric"
              autoComplete="new-password"
              value={adminCodeConfirm}
              onChange={(event) =>
                setAdminCodeConfirm(event.target.value.replace(/\D/g, '').slice(0, 12))
              }
            />
            <div className="grid gap-2 sm:grid-cols-2">
              <Button type="button" variant="ghost" disabled={busy} onClick={closeAdminCode}>
                Отмена
              </Button>
              <Button
                type="submit"
                disabled={busy || adminCode.length < 6 || adminCodeConfirm.length < 6}
              >
                {busy ? 'Сохранение…' : 'Сохранить код'}
              </Button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}

function Summary({ label, value }: { label: string; value: string | number }) {
  return (
    <div className="rounded-xl border border-white/10 bg-black/20 p-3">
      <p className="text-xs text-gray-500">{label}</p>
      <p className="mt-1 font-semibold text-white">{value}</p>
    </div>
  );
}

function BackupCalendar({
  selected,
  min,
  max,
  disabled,
  onChange,
}: {
  selected: string;
  min: string;
  max: string;
  disabled: boolean;
  onChange: (value: string) => void;
}) {
  const [visibleMonth, setVisibleMonth] = useState(selected.slice(0, 7));

  const [year, month] = visibleMonth.split('-').map(Number);
  const first = new Date(year ?? 1970, (month ?? 1) - 1, 1, 12);
  const offset = (first.getDay() + 6) % 7;
  const days = new Date(year ?? 1970, month ?? 1, 0, 12).getDate();
  const minMonth = min.slice(0, 7);
  const maxMonth = max.slice(0, 7);

  function moveMonth(delta: number) {
    const next = new Date(first);
    next.setMonth(next.getMonth() + delta);
    const isoMonth = toISODate(next).slice(0, 7);
    if (isoMonth < minMonth || isoMonth > maxMonth) return;
    setVisibleMonth(isoMonth);
  }

  return (
    <div className={disabled ? 'pointer-events-none opacity-40' : ''}>
      <div className="mb-3 flex items-center justify-between gap-3">
        <button
          type="button"
          className="rounded-lg px-3 py-1 text-slate-300 hover:bg-white/10 disabled:opacity-30"
          disabled={visibleMonth <= minMonth}
          onClick={() => moveMonth(-1)}
          aria-label="Предыдущий месяц"
        >
          ←
        </button>
        <p className="font-semibold text-white">
          {MONTHS[(month ?? 1) - 1]} {year} г.
        </p>
        <button
          type="button"
          className="rounded-lg px-3 py-1 text-slate-300 hover:bg-white/10 disabled:opacity-30"
          disabled={visibleMonth >= maxMonth}
          onClick={() => moveMonth(1)}
          aria-label="Следующий месяц"
        >
          →
        </button>
      </div>
      <div className="grid grid-cols-7 gap-1 text-center text-[11px] text-slate-500">
        {['Пн', 'Вт', 'Ср', 'Чт', 'Пт', 'Сб', 'Вс'].map((day) => (
          <span key={day} className="py-1">
            {day}
          </span>
        ))}
        {Array.from({ length: offset }, (_, index) => (
          <span key={`empty-${index}`} />
        ))}
        {Array.from({ length: days }, (_, index) => {
          const value = `${visibleMonth}-${String(index + 1).padStart(2, '0')}`;
          const available = value >= min && value <= max;
          return (
            <button
              key={value}
              type="button"
              disabled={!available}
              onClick={() => onChange(value)}
              className={`min-h-9 rounded-lg border transition-colors ${
                value === selected
                  ? 'border-blue-500 bg-blue-500/20 text-white'
                  : available
                    ? 'border-white/10 text-slate-300 hover:border-blue-500/60 hover:bg-blue-500/10'
                    : 'border-transparent text-slate-700'
              }`}
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function clampDate(value: string, min: string, max: string) {
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function getBackupDescriptor(
  scope: BackupScope,
  selected: string,
  calendarStart: string,
  calendarEnd: string,
): { fileName: string; label: string; selection?: BackupSelection } {
  const date = parseISODate(selected);
  const year = date.getFullYear();
  const monthIndex = date.getMonth();

  if (scope === 'full') {
    return {
      fileName: `Документы-полная-копия-${todayISO()}.zip`,
      label: 'Весь план',
    };
  }

  if (scope === 'day') {
    const day = diffDays(calendarStart, selected) + 1;
    const label = new Intl.DateTimeFormat('ru-RU', { dateStyle: 'long' }).format(date);
    return {
      fileName: `${String(date.getDate()).padStart(2, '0')}-${String(monthIndex + 1).padStart(2, '0')}-${year}.zip`,
      label,
      selection: { fromDay: day, toDay: day, label },
    };
  }

  const monthStart = clampDate(
    `${year}-${String(monthIndex + 1).padStart(2, '0')}-01`,
    calendarStart,
    calendarEnd,
  );
  const lastDate = new Date(year, monthIndex + 1, 0, 12);
  const monthEnd = clampDate(toISODate(lastDate), calendarStart, calendarEnd);
  const label = `${MONTHS[monthIndex]} ${year}`;
  return {
    fileName: `${MONTHS[monthIndex]}-${year}.zip`,
    label,
    selection: {
      fromDay: diffDays(calendarStart, monthStart) + 1,
      toDay: diffDays(calendarStart, monthEnd) + 1,
      label,
    },
  };
}

function formatDate(value: string) {
  return new Intl.DateTimeFormat('ru-RU', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(value));
}
