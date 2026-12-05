import {
  AccountAvatar,
  AccountUsage,
  ProfileAccount,
  ProfileEditor,
  useAccount,
  useUserProfile,
} from '@/features/account';
import { Card, Typography } from '@/shared/ui';
import { Button } from '@/shared/ui';
import { supabase } from '@/shared/config/supabase';

export default function ProfilePage() {
  const passwordRecovery =
    new URLSearchParams(window.location.search).get('password-recovery') === '1';
  const signupConfirmed =
    new URLSearchParams(window.location.search).get('signup-confirmed') === '1';
  if (signupConfirmed) {
    return (
      <section className="mx-auto flex w-full max-w-xl flex-col gap-5 pt-8">
        <Card title="Регистрация подтверждена">
          <p className="text-sm text-gray-400">
            Электронная почта подтверждена. Войдите с логином и паролем, затем укажите код из
            письма. Первая облачная копия создастся автоматически после входа.
          </p>
          <Button
            variant="primary"
            fullWidth
            onClick={() => {
              void supabase?.auth.signOut({ scope: 'local' }).finally(() => {
                window.location.replace('/profile');
              });
            }}
          >
            Перейти ко входу
          </Button>
        </Card>
      </section>
    );
  }
  if (passwordRecovery) {
    return (
      <section className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <h1 className="text-2xl font-semibold">Восстановление пароля</h1>
        <ProfileAccount>
          <Card>
            <p className="text-sm text-gray-400">
              Задайте новый пароль в открывшемся окне. Рабочие данные недоступны во временной
              recovery-сессии.
            </p>
          </Card>
        </ProfileAccount>
      </section>
    );
  }
  return <RegularProfile />;
}

function RegularProfile() {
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
