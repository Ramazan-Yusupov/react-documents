import { useUserRole } from '@/features/account';
import { isSuperadminActivated } from '@/features/admin';
import { PAGES } from '@/shared/config';
import { supabase } from '@/shared/config/supabase';
import { Badge, Button } from '@/shared/ui';
import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';

interface SubscriptionPlanPreview {
  id: 'free' | 'pro' | 'premium' | 'enterprise';
  name: string;
  price_monthly_rub: number;
  material_storage_limit_bytes: number;
  max_file_size_bytes: number;
  monthly_conversion_limit: number;
  features: unknown;
}

export function SubscriptionsPage() {
  const access = useUserRole();
  if (access.isLoading) {
    return (
      <p role="status" className="py-10 text-center text-gray-400">
        Проверка прав доступа…
      </p>
    );
  }
  if ((access.role !== 'admin' && access.role !== 'superadmin') || !isSuperadminActivated()) {
    return <Navigate to={PAGES.TODAY} replace />;
  }
  return <SubscriptionsPreview />;
}

function SubscriptionsPreview() {
  const [plans, setPlans] = useState<SubscriptionPlanPreview[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let active = true;
    const loadPlans = async () => {
      if (!supabase) {
        if (active) {
          setError('Supabase не настроен.');
          setLoading(false);
        }
        return;
      }
      const { data, error: requestError } = await supabase
        .from('subscription_plans')
        .select(
          'id,name,price_monthly_rub,material_storage_limit_bytes,max_file_size_bytes,monthly_conversion_limit,features',
        )
        .eq('is_public', true)
        .order('sort_order');
      if (!active) return;
      if (requestError) setError(requestError.message);
      else setPlans((data ?? []) as SubscriptionPlanPreview[]);
      setLoading(false);
    };
    void loadPlans();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="grid gap-6">
      <header className="border-b border-white/10 pb-5">
        <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Закрытый раздел</p>
        <h1 className="mt-2 text-3xl font-bold text-white">Тарифы</h1>
        <p className="mt-1 text-sm text-gray-400">Предпросмотр будущих вариантов подписки</p>
      </header>

      <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-4">
        <div className="flex flex-wrap items-center gap-2">
          <Badge text="ЗАКРЫТЫЙ РЕЖИМ" color="yellow" />
          <p className="font-semibold text-amber-200">Подписки ещё недоступны пользователям</p>
        </div>
        <p className="mt-2 text-sm text-amber-100/70">
          Страница доступна только ADMIN и SUPERADMIN после подтверждения персональным кодом. Оплата
          и самостоятельная смена тарифа отключены до согласования окончательных условий.
        </p>
      </div>

      {loading ? (
        <p className="py-10 text-center text-gray-500">Загрузка тарифов…</p>
      ) : error ? (
        <p className="rounded-xl border border-red-500/30 bg-red-500/10 p-4 text-red-300">
          Не удалось загрузить тарифы: {error}
        </p>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {plans.map((plan) => {
            const features = Array.isArray(plan.features)
              ? plan.features.filter((item): item is string => typeof item === 'string')
              : [];
            return (
              <article
                key={plan.id}
                className={`flex min-h-[390px] flex-col rounded-2xl border p-5 ${
                  plan.id === 'pro'
                    ? 'border-blue-500/70 bg-blue-500/[0.08]'
                    : 'border-slate-700 bg-slate-950/60'
                }`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <p className="text-xs uppercase tracking-[0.18em] text-gray-500">Тариф</p>
                    <h2 className="mt-2 text-2xl font-bold text-white">{plan.name}</h2>
                  </div>
                  {plan.id === 'pro' && <Badge text="ОСНОВНОЙ" color="blue" size="sm" />}
                </div>
                <p className="mt-5 text-3xl font-bold text-white">
                  {plan.id === 'enterprise'
                    ? 'По запросу'
                    : `${plan.price_monthly_rub.toLocaleString('ru-RU')} ₽`}
                </p>
                {plan.id !== 'enterprise' && <p className="mt-1 text-xs text-gray-500">за месяц</p>}

                <dl className="mt-6 grid gap-2 text-sm">
                  <PlanLimit
                    label="Хранилище"
                    value={formatBytes(plan.material_storage_limit_bytes)}
                  />
                  <PlanLimit label="Размер файла" value={formatBytes(plan.max_file_size_bytes)} />
                  <PlanLimit
                    label="Конвертации"
                    value={`${plan.monthly_conversion_limit} / месяц`}
                  />
                </dl>

                <ul className="mt-5 grid gap-2 text-sm text-gray-400">
                  {features.map((feature) => (
                    <li key={feature} className="flex gap-2">
                      <span className="text-blue-400">✓</span>
                      <span>{feature}</span>
                    </li>
                  ))}
                </ul>

                <Button className="mt-auto w-full" variant="secondary" disabled>
                  Покупка отключена
                </Button>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function PlanLimit({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg bg-black/20 px-3 py-2">
      <dt className="text-gray-500">{label}</dt>
      <dd className="text-right font-semibold text-gray-200">{value}</dd>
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
