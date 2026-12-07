import { useAccount } from './useAccount';
import { useContext, useState, type FormEvent, type ReactNode } from 'react';
import { AccountSavingContext } from './AccountSavingContext';
import { EmailAuthForm } from './EmailAuthForm';
import { supabase } from '@/shared/config/supabase';
import { Button, Card, Input, Modal, toast } from '@/shared/ui';
import { Badge } from '@/shared/ui';
import { useUserRole } from './useUserRole';
import { forgetTrustedDevice } from './trustedDevice';

function GuestActions() {
  const [mode, setMode] = useState<'login' | 'register' | null>(null);
  return (
    <>
      <div className="grid grid-cols-2 gap-2">
        <Button variant="primary" onClick={() => setMode('login')}>
          Вход
        </Button>
        <Button onClick={() => setMode('register')}>Регистрация</Button>
      </div>
      {mode && <EmailAuthForm initialMode={mode} onClose={() => setMode(null)} />}
    </>
  );
}

function AccountControls({ children }: { children: ReactNode }) {
  const user = useAccount();
  const access = useUserRole();
  const saving = useContext(AccountSavingContext);
  if (user === undefined) return <p role="status">Загрузка аккаунта…</p>;
  if (!user) return <GuestActions />;
  return (
    <>
      {children}
      <Card title="Аккаунт">
        <p className="text-sm text-gray-400">План и прогресс сохраняются в аккаунте Supabase.</p>
        <p className="wrap-anywhere">{user.email}</p>
        {!access.isLoading && (
          <Badge
            text={access.role.toUpperCase()}
            color={
              access.role === 'superadmin' ? 'yellow' : access.role === 'admin' ? 'blue' : 'gray'
            }
            size="sm"
          />
        )}
        <PasswordManager />
        <Button
          disabled={saving}
          variant="ghost"
          onClick={async () => {
            const result = await supabase?.auth.signOut({ scope: 'local' });
            if (result?.error) toast.error(result.error.message);
          }}
        >
          {saving ? 'Сохранение…' : 'Выйти'}
        </Button>
      </Card>
    </>
  );
}

function PasswordManager() {
  const recoveryRequested =
    new URLSearchParams(window.location.search).get('password-recovery') === '1';
  const [open, setOpen] = useState(recoveryRequested);
  const [password, setPassword] = useState('');
  const [confirmation, setConfirmation] = useState('');
  const [busy, setBusy] = useState(false);

  const close = () => {
    if (recoveryRequested) {
      void supabase?.auth.signOut({ scope: 'local' }).finally(() => {
        window.location.replace('/profile');
      });
      return;
    }
    setOpen(false);
    setPassword('');
    setConfirmation('');
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!supabase || busy) return;
    if (password.length < 8) {
      toast.error('Пароль должен содержать не менее 8 символов.');
      return;
    }
    if (password !== confirmation) {
      toast.error('Пароли не совпадают.');
      return;
    }
    setBusy(true);
    const { data: revokeData, error: revokeError } = await supabase.functions.invoke(
      'email-login',
      { body: { action: 'revoke-trusted-devices', reason: 'Изменение пароля' } },
    );
    if (revokeError || revokeData?.error) {
      toast.error(
        revokeData?.error ||
          revokeError?.message ||
          'Не удалось отключить доверенные устройства.',
      );
      setBusy(false);
      return;
    }
    forgetTrustedDevice();
    const { error } = await supabase.auth.updateUser({ password });
    if (error) {
      toast.error(error.message);
      setBusy(false);
      return;
    }
    toast.success('Пароль изменён. Выполните вход с новым паролем.');
    const signOut = await supabase.auth.signOut({ scope: 'global' });
    if (signOut.error) toast.error('Пароль изменён, но не удалось завершить другие сессии.');
    window.location.replace('/profile');
  };

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        Изменить пароль
      </Button>
      <Modal
        open={open}
        onClose={close}
        title={recoveryRequested ? 'Создание нового пароля' : 'Изменение пароля'}
        closeOnBackdrop={!busy}
      >
        <form className="grid gap-4" onSubmit={(event) => void submit(event)}>
          <p className="text-sm text-gray-400">
            После сохранения все активные сессии завершатся. Потребуется войти заново.
          </p>
          <Input
            required
            autoFocus
            label="Новый пароль"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <Input
            required
            label="Повторите новый пароль"
            type="password"
            autoComplete="new-password"
            minLength={8}
            value={confirmation}
            onChange={(event) => setConfirmation(event.target.value)}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Button type="button" variant="ghost" disabled={busy} onClick={close}>
              Отмена
            </Button>
            <Button type="submit" variant="primary" disabled={busy}>
              {busy ? 'Сохранение…' : 'Сохранить пароль'}
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function ProfileAccount({ children }: { children: ReactNode }) {
  return supabase ? (
    <AccountControls>{children}</AccountControls>
  ) : (
    <>
      {children}
      <Card title="Аккаунт">Гостевой режим</Card>
    </>
  );
}
