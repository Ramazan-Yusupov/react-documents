import { supabase } from '@/shared/config/supabase';
import { Button, Card } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { FaRotate } from 'react-icons/fa6';
import { useUserRole } from './useUserRole';

interface Usage {
  materialBytes: number;
  backupBytes?: number;
  storageBytes?: number;
  materialLimitBytes: number;
  maxFileSizeBytes: number;
  monthlyConversions: number;
  monthlyConversionLimit: number;
}

export function AccountUsage() {
  const access = useUserRole();
  const [usage, setUsage] = useState<Usage | null>(null);
  const [loading, setLoading] = useState(true);

  const load = async () => {
    if (!supabase) return;
    setLoading(true);
    const result = await supabase.rpc('get_my_account_usage');
    setUsage(result.data as Usage | null);
    setLoading(false);
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  if (!usage && loading) return null;
  if (!usage) return null;
  const storageBytes = usage.storageBytes ?? usage.materialBytes;

  return (
    <Card title="Лимиты аккаунта">
      <div className="grid gap-5">
        <UsageProgress
          label="Облачное хранилище"
          value={storageBytes}
          limit={usage.materialLimitBytes}
          valueLabel={`${formatBytes(storageBytes)} из ${formatBytes(usage.materialLimitBytes)}`}
        />
        {!access.isLoading && access.role !== 'user' && (
          <UsageProgress
            label="Серверные конвертации за месяц"
            value={usage.monthlyConversions}
            limit={usage.monthlyConversionLimit}
            valueLabel={`${usage.monthlyConversions} из ${usage.monthlyConversionLimit}`}
          />
        )}
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-gray-500">
          <span>Максимальный размер файла: {formatBytes(usage.maxFileSizeBytes)}</span>
          <Button size="sm" variant="ghost" icon={<FaRotate />} disabled={loading} onClick={load}>
            Обновить
          </Button>
        </div>
      </div>
    </Card>
  );
}

function UsageProgress({
  label,
  value,
  limit,
  valueLabel,
}: {
  label: string;
  value: number;
  limit: number;
  valueLabel: string;
}) {
  const percentage = limit > 0 ? Math.min(100, (value / limit) * 100) : 100;
  const warning = percentage >= 80;
  const critical = percentage >= 90;
  return (
    <div>
      <div className="mb-2 flex items-center justify-between gap-3 text-sm">
        <span className="text-gray-300">{label}</span>
        <span className={warning ? 'font-semibold text-amber-300' : 'text-gray-400'}>
          {valueLabel}
        </span>
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-white/10">
        <div
          className={`h-full rounded-full transition-all ${warning ? 'bg-amber-400' : 'bg-blue-500'}`}
          style={{ width: `${percentage}%` }}
        />
      </div>
      {warning && percentage < 100 && (
        <p className={`mt-2 text-xs ${critical ? 'text-orange-300' : 'text-amber-300'}`}>
          {critical
            ? 'Хранилище заполнено больше чем на 90%. Удалите ненужные файлы или сохраните резервную копию на устройство.'
            : 'Использовано больше 80% доступного лимита.'}
        </p>
      )}
      {percentage >= 100 && <p className="mt-2 text-xs text-red-400">Лимит исчерпан.</p>}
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
