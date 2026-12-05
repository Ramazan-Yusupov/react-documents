import { supabase } from '@/shared/config/supabase';
import { useEffect, useState } from 'react';
import { useAccount } from './useAccount';

export type UserRole = 'user' | 'admin' | 'superadmin';

interface UserAccess {
  role: UserRole;
  status: 'active' | 'banned';
  isLoading: boolean;
}

export function useUserRole(): UserAccess {
  const user = useAccount();
  const [loaded, setLoaded] = useState<{
    userId: string;
    role: UserRole;
    status: 'active' | 'banned';
  } | null>(null);

  useEffect(() => {
    if (!user || !supabase) return;
    let active = true;
    void supabase
      .from('user_roles')
      .select('role,status')
      .eq('user_id', user.id)
      .single()
      .then(({ data }) => {
        if (!active) return;
        const role = data?.role;
        const status = data?.status;
        setLoaded({
          userId: user.id,
          role: role === 'admin' || role === 'superadmin' ? role : 'user',
          status: status === 'banned' ? 'banned' : 'active',
        });
      });
    return () => {
      active = false;
    };
  }, [user]);

  if (!user || !supabase) return { role: 'user', status: 'active', isLoading: user === undefined };
  if (!loaded || loaded.userId !== user.id) {
    return { role: 'user', status: 'active', isLoading: true };
  }
  return { role: loaded.role, status: loaded.status, isLoading: false };
}
