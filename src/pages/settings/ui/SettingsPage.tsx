import { useRef, useState } from 'react';

import {
  createFullBackup,
  inspectFullBackup,
  restore,
  restoreFullBackup,
  snapshot,
  validateBackup,
  type InspectedBackup,
} from '@/features/backup';
import { useAccount } from '@/features/account';
import { useProgressStore } from '@/entities/progress';
import { supabase } from '@/shared/config/supabase';
import { Button, Card, Input, Modal, Typography, toast } from '@/shared/ui';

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
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState('');
  const [inspected, setInspected] = useState<InspectedBackup | null>(null);
  const [legacyBackup, setLegacyBackup] = useState<unknown>(null);
  const [resetOpen, setResetOpen] = useState(false);
  const [resetPassword, setResetPassword] = useState('');

  function handleJsonExport() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    download(blob, `documents-backup-${new Date().toISOString().slice(0, 10)}.json`);
    toast.success('JSON-копия создана. Прикреплённые файлы в неё не входят.');
  }

  async function handleFullExport() {
    setBusy(true);
    setProgress('Подготовка архива…');
    try {
      const { blob, summary } = await createFullBackup((completed, total) =>
        setProgress(`Добавление файлов: ${completed} из ${total}`),
      );
      download(blob, `documents-full-backup-${new Date().toISOString().slice(0, 10)}.zip`);
      toast.success(`Полная копия создана: ${summary.files} файлов.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось создать полную копию.');
    } finally {
      setBusy(false);
      setProgress('');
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
        setInspected(await inspectFullBackup(file));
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
  }

  async function confirmImport() {
    setBusy(true);
    try {
      if (inspected) {
        await restoreFullBackup(inspected, (completed, total) =>
          setProgress(`Восстановление файлов: ${completed} из ${total}`),
        );
      } else if (validateBackup(legacyBackup)) {
        restore(legacyBackup);
      } else {
        throw new Error('Резервная копия больше недоступна.');
      }
      toast.success('Данные успешно восстановлены.');
      setInspected(null);
      setLegacyBackup(null);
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
        <Card title="Резервная копия">
          <Typography align="start" tone="muted" className="text-sm">
            Полная ZIP-копия содержит карточки, материалы, заметки, настройки и прикреплённые файлы
            с проверкой целостности.
          </Typography>
          <Button
            variant="primary"
            fullWidth
            disabled={busy}
            onClick={() => void handleFullExport()}
          >
            Создать полную ZIP-копию
          </Button>
          <Button variant="secondary" fullWidth disabled={busy} onClick={handleJsonExport}>
            Экспортировать только данные JSON
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".zip,.json,application/zip,application/json"
            className="hidden"
            onChange={(event) => void handleImport(event.target.files?.[0])}
          />
          <Button fullWidth disabled={busy} onClick={() => fileInputRef.current?.click()}>
            Импортировать резервную копию
          </Button>
          {progress && (
            <Typography align="start" tone="muted" className="text-xs">
              {progress}
            </Typography>
          )}
          <Typography align="start" tone="muted" className="text-xs">
            Перед восстановлением архив будет проверен. Текущие данные заменяются только после
            подтверждения.
          </Typography>
        </Card>

        <Card title="О приложении">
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

        {account && (
          <Card title="Сброс календаря" border="1px" borderColor="rgba(239, 68, 68, 0.3)">
            <Typography align="start" tone="muted" className="text-sm">
              Очищает даты выполнения, частичный прогресс и активность календаря. Карточки,
              материалы, заметки и файлы сохраняются.
            </Typography>
            <Button variant="danger" fullWidth disabled={busy} onClick={() => setResetOpen(true)}>
              Сбросить календарь
            </Button>
          </Card>
        )}
      </div>

      <Modal
        open={Boolean(inspected || legacyBackup)}
        onClose={closeImport}
        title="Подтверждение восстановления"
        closeOnBackdrop={!busy}
      >
        <div className="grid gap-4">
          {inspected ? (
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
              <Summary label="Дней" value={inspected.summary.days} />
              <Summary label="Карточек" value={inspected.summary.cards} />
              <Summary label="Материалов" value={inspected.summary.materials} />
              <Summary label="Заметок" value={inspected.summary.notes} />
              <Summary label="Файлов" value={inspected.summary.files} />
              <Summary label="Размер файлов" value={formatBytes(inspected.summary.fileBytes)} />
            </div>
          ) : (
            <p className="text-sm text-gray-400">Выбрана JSON-копия без прикреплённых файлов.</p>
          )}
          <div className="rounded-xl border border-red-500/30 bg-red-500/10 p-3 text-sm text-red-200">
            Текущие карточки, материалы, заметки и статусы будут заменены данными из копии.
          </div>
          {progress && <p className="text-xs text-gray-400">{progress}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <Button variant="ghost" disabled={busy} onClick={closeImport}>
              Отмена
            </Button>
            <Button variant="danger" disabled={busy} onClick={() => void confirmImport()}>
              {busy ? 'Восстановление…' : 'Заменить текущие данные'}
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
