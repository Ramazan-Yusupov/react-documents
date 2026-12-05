import {
  AccountAvatar,
  AccountUsage,
  ProfileAccount,
  ProfileEditor,
  useAccount,
  useUserProfile,
} from '@/features/account';
import { Card, Typography } from '@/shared/ui';

export default function ProfilePage() {
  const account = useAccount();
  const { profile } = useUserProfile();
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-semibold">Профиль</h1>
      <ProfileAccount>
        <Card>
          <div className="flex items-center gap-4">
            <AccountAvatar size="xl" />
            <div className="min-w-0">
              <Typography as="h2" align="start" className="truncate">
                {profile?.displayName ?? 'Пользователь'}
              </Typography>
              {profile?.username && (
                <Typography align="start" tone="muted" className="truncate text-sm">
                  @{profile.username}
                </Typography>
              )}
              <Typography align="start" tone="muted" className="truncate text-sm">
                {account?.email ?? 'Локальный профиль'}
              </Typography>
            </div>
          </div>
        </Card>
        {account && <ProfileEditor />}
        {account && <AccountUsage />}
      </ProfileAccount>
    </section>
  );
}
