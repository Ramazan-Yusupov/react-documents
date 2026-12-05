import { Avatar } from '@/shared/ui';
import { useAccount } from './useAccount';
import { useUserProfile } from './useUserProfile';

export function AccountAvatar({ size }: { size: 'sm' | 'xl' }) {
  const user = useAccount();
  const { profile } = useUserProfile();
  return (
    <Avatar
      size={size}
      src={profile?.avatarUrl ?? undefined}
      name={profile?.displayName || user?.email || 'Планер'}
      alt="Аватар профиля"
    />
  );
}
