import { AccountAvatar, ProfileAccount, useAccount } from '@/features/account';
import { Card, Typography } from '@/shared/ui';

export default function ProfilePage() {
  const account = useAccount();
  return (
    <section className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <h1 className="text-2xl font-semibold">Профиль</h1>
      <ProfileAccount>
        <Card>
          <div className="flex items-center gap-4">
            <AccountAvatar size="xl" />
            <div className="min-w-0">
              <Typography as="h2" align="start" className="truncate">Пользователь</Typography>
              <Typography align="start" tone="muted" className="truncate text-sm">
                {account?.email ?? 'Локальный профиль'}
              </Typography>
            </div>
          </div>
        </Card>
      </ProfileAccount>
    </section>
  );
}
