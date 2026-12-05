import { supabase } from '@/shared/config/supabase';
import { useCallback, useEffect, useState } from 'react';
import { useAccount } from './useAccount';

export interface UserProfile {
  username: string;
  displayName: string;
  avatarPath: string | null;
  avatarUrl: string | null;
}

export function useUserProfile() {
  const user = useAccount();
  const [profile, setProfile] = useState<UserProfile | null>(null);

  const load = useCallback(async () => {
    if (!user || !supabase) {
      setProfile(null);
      return;
    }
    const { data } = await supabase
      .from('user_profiles')
      .select('username,display_name,avatar_path')
      .eq('user_id', user.id)
      .maybeSingle();
    if (!data) return;
    let avatarUrl: string | null = null;
    if (data.avatar_path) {
      const signed = await supabase.storage
        .from('profile-avatars')
        .createSignedUrl(data.avatar_path, 3600);
      avatarUrl = signed.data?.signedUrl ?? null;
    }
    setProfile({
      username: data.username,
      displayName: data.display_name,
      avatarPath: data.avatar_path,
      avatarUrl,
    });
  }, [user]);

  useEffect(() => {
    const timer = window.setTimeout(() => void load(), 0);
    window.addEventListener('account-profile-updated', load);
    return () => {
      window.clearTimeout(timer);
      window.removeEventListener('account-profile-updated', load);
    };
  }, [load]);

  return { profile, reload: load };
}
