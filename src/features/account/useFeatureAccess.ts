import { supabase } from '@/shared/config/supabase';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useAccount } from './useAccount';
import { useUserRole } from './useUserRole';

export const FEATURE_KEYS = [
  'conversion',
  'subscriptions',
  'test_today',
  'admin_ban_users',
  'admin_manage_quotas',
  'admin_delete_users',
  'admin_manage_roles',
] as const;
export type FeatureKey = (typeof FEATURE_KEYS)[number];
export type FeatureAccess = Record<FeatureKey, boolean>;

const EMPTY_ACCESS: FeatureAccess = {
  conversion: false,
  subscriptions: false,
  test_today: false,
  admin_ban_users: false,
  admin_manage_quotas: false,
  admin_delete_users: false,
  admin_manage_roles: false,
};

const ALL_ACCESS: FeatureAccess = {
  conversion: true,
  subscriptions: true,
  test_today: true,
  admin_ban_users: true,
  admin_manage_quotas: true,
  admin_delete_users: true,
  admin_manage_roles: true,
};

export function useFeatureAccess() {
  const account = useAccount();
  const role = useUserRole();
  const [loaded, setLoaded] = useState<{ userId: string; access: FeatureAccess } | null>(null);

  const load = useCallback(async () => {
    if (!account || !supabase || role.isLoading || role.role === 'superadmin') return;
    const { data } = await supabase
      .from('user_feature_access')
      .select('feature_key,enabled')
      .eq('user_id', account.id)
      .eq('enabled', true);
    const next = { ...EMPTY_ACCESS };
    for (const row of data ?? []) {
      if (FEATURE_KEYS.includes(row.feature_key as FeatureKey)) {
        next[row.feature_key as FeatureKey] = true;
      }
    }
    setLoaded({ userId: account.id, access: next });
  }, [account, role.isLoading, role.role]);

  useEffect(() => {
    // Загрузка синхронизирует React с внешним хранилищем Supabase.
    // oxlint-disable-next-line react/set-state-in-effect
    void load();
    const refresh = () => void load();
    window.addEventListener('focus', refresh);
    window.addEventListener('feature-access-changed', refresh);
    return () => {
      window.removeEventListener('focus', refresh);
      window.removeEventListener('feature-access-changed', refresh);
    };
  }, [load]);

  const isSuperadmin = !role.isLoading && role.role === 'superadmin';
  const isLoading =
    role.isLoading ||
    account === undefined ||
    Boolean(account && !isSuperadmin && (!loaded || loaded.userId !== account.id));
  const access = isSuperadmin
    ? ALL_ACCESS
    : account && loaded?.userId === account.id
      ? loaded.access
      : EMPTY_ACCESS;

  return useMemo(() => ({ ...access, isLoading, reload: load }), [access, isLoading, load]);
}
