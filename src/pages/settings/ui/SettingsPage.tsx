import { useRef } from 'react';

import { restore, snapshot, validateBackup } from '@/features/backup';
import { Button, Card, Typography, toast } from '@/shared/ui';

export function SettingsPage() {
  const fileInputRef = useRef<HTMLInputElement>(null);

  function handleExport() {
    const blob = new Blob([JSON.stringify(snapshot(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `documents-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success('Резервная копия создана');
  }

  async function handleImport(file?: File) {
    if (!file) return;
    try {
      const parsed: unknown = JSON.parse(await file.text());
      if (!validateBackup(parsed)) {
        toast.error('Файл не является корректной резервной копией');
        return;
      }
      restore(parsed);
      toast.success('Данные успешно восстановлены');
    } catch {
      toast.error('Не удалось прочитать файл');
    } finally {
      if (fileInputRef.current) fileInputRef.current.value = '';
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
            Сохраните карточки, материалы, заметки и статусы проверки в JSON-файл.
          </Typography>
          <Button variant="primary" fullWidth onClick={handleExport}>
            Экспортировать данные
          </Button>
          <input
            ref={fileInputRef}
            type="file"
            accept=".json,application/json"
            className="hidden"
            onChange={(event) => handleImport(event.target.files?.[0])}
          />
          <Button fullWidth onClick={() => fileInputRef.current?.click()}>
            Импортировать резервную копию
          </Button>
          <Typography align="start" tone="muted" className="text-xs">
            Импорт заменит текущие карточки, материалы и статусы проверки.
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
      </div>
    </div>
  );
}
