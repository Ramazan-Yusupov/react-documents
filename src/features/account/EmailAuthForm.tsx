import { supabase } from '@/shared/config/supabase';
import { PAGES } from '@/shared/config';
import { useState, type FormEvent } from 'react';
import { Button, Input, Modal } from '@/shared/ui';
import {
  getTrustedDeviceToken,
  hasActiveTrustedDevice,
  rememberTrustedDevice,
} from './trustedDevice';

function authErrorMessage(error: unknown) {
  const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
  const message = error instanceof Error ? error.message.toLowerCase() : '';
  switch (code) {
    case 'invalid_credentials':
      return 'Неверная почта или пароль.';
    case 'weak_password':
      return 'Пароль слишком простой. Выбери более надёжный пароль.';
    case 'email_address_invalid':
      return 'Проверь адрес электронной почты.';
    case 'user_already_exists':
      return 'Аккаунт с такой почтой уже существует.';
    case 'over_email_send_rate_limit':
      return 'Достигнут лимит отправки писем. Попробуй позже.';
    case 'over_request_rate_limit':
      return 'Слишком много попыток. Попробуй позже.';
    case 'otp_expired':
      return 'Код истёк или введён неверно. Запроси новый код.';
  }
  if (message.includes('error sending confirmation email'))
    return 'Не удалось отправить письмо подтверждения. Попробуй позже.';
  if (message.includes('email rate limit exceeded'))
    return 'Достигнут лимит отправки писем. Попробуй позже.';
  if (error instanceof Error && /[А-Яа-яЁё]/.test(error.message)) return error.message;
  return 'Не удалось выполнить запрос. Попробуй ещё раз.';
}

export function EmailAuthForm({
  initialMode,
  onClose,
}: {
  initialMode: 'login' | 'register';
  onClose: () => void;
}) {
  const [register, setRegister] = useState(initialMode === 'register');
  const [recover, setRecover] = useState(false);
  const [recoverySent, setRecoverySent] = useState(false);
  const [verify, setVerify] = useState(false);
  const [displayName, setDisplayName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [verifiedEmail, setVerifiedEmail] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [resent, setResent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const auth = supabase?.auth;
  const signupRedirect = new URL(PAGES.PROFILE, window.location.origin);
  signupRedirect.searchParams.set('signup-confirmed', '1');
  const signupOptions = { emailRedirectTo: signupRedirect.href };

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try {
      await action();
    } catch (e) {
      setError(authErrorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    void run(async () => {
      if (!auth || !supabase) {
        setError('Вход пока не настроен.');
        return;
      }
      const address = email.trim();
      if (recover) {
        const redirectTo = new URL(PAGES.PROFILE, window.location.origin);
        redirectTo.searchParams.set('password-recovery', '1');
        const { error: recoveryError } = await auth.resetPasswordForEmail(address, {
          redirectTo: redirectTo.href,
        });
        if (recoveryError) throw recoveryError;
        setRecoverySent(true);
        return;
      }
      if (verify && !register) {
        const trustedDeviceToken = getTrustedDeviceToken();
        const { error: verifyError } = await auth.verifyOtp({
          email: verifiedEmail,
          token: code.trim(),
          type: 'email',
        });
        if (verifyError) {
          await supabase.functions.invoke('email-login', {
            body: { action: 'otp-failed', email: verifiedEmail },
          });
          throw verifyError;
        }
        const { data, error: completeError } = await supabase.functions.invoke('email-login', {
          body: { action: 'complete', trustedDeviceToken },
        });
        if (completeError || data?.error) {
          await auth.signOut({ scope: 'local' });
          throw new Error(data?.error || completeError?.message || 'Вход не подтверждён.');
        }
        rememberTrustedDevice(data?.trustedUntil);
        onClose();
        return;
      }
      if (verify) return;
      if (register) {
        const normalizedUsername = username.trim().toLowerCase();
        if (!/^[a-z0-9_]{3,30}$/.test(normalizedUsername)) {
          setError('Логин: 3–30 латинских букв, цифр или символов подчёркивания.');
          return;
        }
        const { data, error } = await auth.signUp({
          email: address,
          password,
          options: {
            ...signupOptions,
            data: { display_name: displayName.trim(), username: normalizedUsername },
          },
        });
        if (error) throw error;
        if (!data.session) {
          setVerify(true);
          setPassword('');
        }
      } else {
        const trustedDeviceToken = getTrustedDeviceToken();
        const { data, error } = await supabase.functions.invoke('email-login', {
          body: { action: 'start', login: address, password, trustedDeviceToken },
        });
        if (error || data?.error) {
          throw new Error(data?.error || error?.message || 'Не удалось отправить код.');
        }
        if (data?.trusted) {
          const { error: signInError } = await auth.signInWithPassword({
            email: String(data.email || address),
            password,
          });
          if (signInError) throw signInError;
          const { data: trustedData, error: trustedError } = await supabase.functions.invoke(
            'email-login',
            { body: { action: 'complete-trusted', trustedDeviceToken } },
          );
          if (trustedError || trustedData?.error) {
            await auth.signOut({ scope: 'local' });
            throw new Error(
              trustedData?.error || trustedError?.message || 'Доверенный вход не подтверждён.',
            );
          }
          rememberTrustedDevice(trustedData?.trustedUntil || data.trustedUntil);
          onClose();
          return;
        }
        setVerifiedEmail(String(data.email || address));
        setVerify(true);
        setCode('');
      }
    });
  }

  return (
    <Modal
      open
      onClose={onClose}
      title={
        recover
          ? 'Восстановление пароля'
          : verify
            ? 'Проверь электронную почту'
            : register
              ? 'Регистрация'
              : 'Безопасный вход'
      }
    >
      <form onSubmit={submit} className="flex min-w-0 flex-col gap-3">
        {recover ? (
          <>
            <p className="text-center text-sm text-gray-400">
              Укажите почту аккаунта. Мы отправим одноразовую ссылку для создания нового пароля.
            </p>
            <Input
              required
              label="Электронная почта"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
            {recoverySent && (
              <p role="status" className="text-center text-sm text-green-400">
                Если аккаунт существует, письмо для восстановления отправлено.
              </p>
            )}
          </>
        ) : verify ? (
          <>
            <p className="wrap-anywhere text-center text-sm text-gray-400">
              {register
                ? `Открой письмо на ${email.trim()} и перейди по ссылке для подтверждения аккаунта.`
                : `Мы отправили одноразовый код на почту, связанную с логином ${email.trim()}. Он действует 10 минут.`}
            </p>
            {!register && (
              <Input
                required
                label="Код из письма"
                inputMode="numeric"
                autoComplete="one-time-code"
                minLength={6}
                maxLength={10}
                value={code}
                onChange={(event) => setCode(event.target.value.replace(/\D/g, ''))}
              />
            )}
            {resent && (
              <p role="status" className="text-center">
                Письмо отправлено повторно.
              </p>
            )}
            <Button
              type="button"
              variant="ghost"
              disabled={busy}
              onClick={() =>
                void run(async () => {
                  if (!auth || !supabase) return;
                  setResent(false);
                  if (register) {
                    const { error } = await auth.resend({
                      type: 'signup',
                      email: email.trim(),
                      options: signupOptions,
                    });
                    if (error) throw error;
                  } else {
                    const { data, error } = await supabase.functions.invoke('email-login', {
                      body: {
                        action: 'start',
                        login: email.trim(),
                        password,
                        trustedDeviceToken: getTrustedDeviceToken(),
                        forceOtp: true,
                      },
                    });
                    if (error || data?.error) {
                      throw new Error(data?.error || error?.message || 'Не удалось отправить код.');
                    }
                    setVerifiedEmail(String(data.email || email.trim()));
                  }
                  setResent(true);
                })
              }
            >
              Отправить письмо ещё раз
            </Button>
          </>
        ) : (
          <>
            {register && (
              <>
                <Input
                  required
                  label="Имя"
                  autoComplete="name"
                  minLength={2}
                  maxLength={80}
                  value={displayName}
                  onChange={(event) => setDisplayName(event.target.value)}
                />
                <Input
                  required
                  label="Логин"
                  autoComplete="username"
                  minLength={3}
                  maxLength={30}
                  value={username}
                  onChange={(event) =>
                    setUsername(event.target.value.toLowerCase().replace(/[^a-z0-9_]/g, ''))
                  }
                  hint="Латинские буквы, цифры и _"
                />
              </>
            )}
            <Input
              required
              label={register ? 'Электронная почта' : 'Логин или электронная почта'}
              type={register ? 'email' : 'text'}
              autoComplete="username"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
            <Input
              required
              label="Пароль"
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </>
        )}
        {error && (
          <p role="alert" className="wrap-anywhere text-center text-sm text-red-400">
            {error}
          </p>
        )}
        {(recover || !verify || !register) && (
          <Button type="submit" variant="primary" disabled={busy}>
            {recover
              ? recoverySent
                ? 'Отправить письмо ещё раз'
                : 'Восстановить пароль'
              : verify
                ? 'Подтвердить и войти'
                : register
                  ? 'Зарегистрироваться'
                  : hasActiveTrustedDevice()
                    ? 'Войти'
                    : 'Получить код для входа'}
          </Button>
        )}
        {!register && !verify && !recover && (
          <Button type="button" variant="ghost" disabled={busy} onClick={() => setRecover(true)}>
            Забыли пароль?
          </Button>
        )}
        <Button
          type="button"
          variant="ghost"
          disabled={busy}
          onClick={() => {
            if (recover) {
              setRecover(false);
              setRecoverySent(false);
              setError('');
              return;
            }
            setRegister(verify ? false : !register);
            setVerify(false);
            setResent(false);
            setPassword('');
            setCode('');
            setError('');
          }}
        >
          {recover
            ? 'Вернуться ко входу'
            : verify
              ? 'Перейти ко входу'
              : register
                ? 'Уже есть аккаунт'
                : 'Создать аккаунт'}
        </Button>
      </form>
    </Modal>
  );
}
