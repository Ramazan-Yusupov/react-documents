import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function sessionIdFromJwt(authorization: string) {
  try {
    const token = authorization.replace(/^Bearer\s+/i, '');
    const payload = token.split('.')[1];
    if (!payload) return null;
    const base64 = payload.replaceAll('-', '+').replaceAll('_', '/');
    const normalized = base64.padEnd(Math.ceil(base64.length / 4) * 4, '=');
    const decoded = JSON.parse(atob(normalized)) as { session_id?: string };
    return decoded.session_id ?? null;
  } catch {
    return null;
  }
}

function requestMetadata(request: Request) {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0]?.trim();
  return {
    ipAddress:
      request.headers.get('cf-connecting-ip') ||
      request.headers.get('x-real-ip') ||
      forwarded ||
      'unknown',
    userAgent: (request.headers.get('user-agent') || 'unknown').slice(0, 500),
  };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!url || !anonKey || !serviceKey) return json({ error: 'Сервис входа не настроен.' }, 503);

  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const metadata = requestMetadata(request);

  try {
    const body = await request.json();
    const action = String(body.action || '');

    const resolveUserId = async (login: string) => {
      if (!login.includes('@')) {
        const { data } = await admin
          .from('user_profiles')
          .select('user_id')
          .eq('username', login)
          .maybeSingle();
        return data?.user_id ?? null;
      }
      const { data } = await admin.rpc('resolve_auth_user_id_by_email', {
        account_email: login,
      });
      return typeof data === 'string' ? data : null;
    };

    const recordAttempt = async ({
      login,
      userId,
      stage,
      outcome,
      reason,
    }: {
      login: string;
      userId: string | null;
      stage: 'password' | 'otp' | 'session';
      outcome: 'success' | 'failed' | 'blocked';
      reason?: string;
    }) => {
      await admin.from('auth_login_attempts').insert({
        user_id: userId,
        login_identifier: login.slice(0, 254),
        stage,
        outcome,
        reason: reason?.slice(0, 300) ?? null,
        ip_address: metadata.ipAddress.slice(0, 100),
        user_agent: metadata.userAgent,
      });
      await admin.from('audit_logs').insert({
        actor_id: outcome === 'success' ? userId : null,
        target_user_id: userId,
        event_type:
          outcome === 'success'
            ? 'auth.login_success'
            : outcome === 'blocked'
              ? 'auth.login_blocked'
              : 'auth.login_failed',
        severity: outcome === 'success' ? 'info' : 'warning',
        entity_type: 'auth',
        entity_id: userId,
        details: {
          login,
          stage,
          reason: reason ?? null,
          ip_address: metadata.ipAddress,
          user_agent: metadata.userAgent,
        },
      });
    };

    const isTemporarilyBlocked = async (login: string) => {
      const since = new Date(Date.now() - 15 * 60_000).toISOString();
      const { count } = await admin
        .from('auth_login_attempts')
        .select('id', { head: true, count: 'exact' })
        .eq('login_identifier', login)
        .eq('ip_address', metadata.ipAddress)
        .eq('outcome', 'failed')
        .gte('created_at', since);
      return (count ?? 0) >= 5;
    };

    if (action === 'record-backup-event') {
      const authorization = request.headers.get('Authorization') ?? '';
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      const user = userData.user;
      if (!user) return json({ error: 'Требуется вход в аккаунт.' }, 401);
      const { data: verifiedSession } = await userClient.rpc('current_session_is_verified');
      if (!verifiedSession) return json({ error: 'Требуется подтверждённая сессия.' }, 403);
      const kind = body.kind === 'export' ? 'exported' : body.kind === 'import' ? 'imported' : null;
      if (!kind) return json({ error: 'Недопустимый тип события.' }, 400);
      const details = body.details && typeof body.details === 'object' ? body.details : {};
      await admin.from('audit_logs').insert({
        actor_id: user.id,
        target_user_id: user.id,
        event_type: `backup.${kind}`,
        severity: 'info',
        entity_type: 'backup',
        entity_id: user.id,
        details: {
          ...details,
          ip_address: metadata.ipAddress,
          user_agent: metadata.userAgent,
        },
      });
      return json({ success: true });
    }

    if (action === 'authorize-backup-restore') {
      const authorization = request.headers.get('Authorization') ?? '';
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      const user = userData.user;
      if (!user?.email) return json({ error: 'Требуется вход в аккаунт.' }, 401);

      const { data: verifiedSession } = await userClient.rpc('current_session_is_verified');
      if (!verifiedSession) {
        return json({ error: 'Требуется подтверждённая сессия.' }, 403);
      }

      const password = String(body.password || '');
      if (!password) return json({ error: 'Введите текущий пароль.' }, 400);
      const login = user.email.toLowerCase();
      if (await isTemporarilyBlocked(login)) {
        await recordAttempt({
          login,
          userId: user.id,
          stage: 'password',
          outcome: 'blocked',
          reason: 'Слишком много попыток подтверждения восстановления резервной копии',
        });
        return json({ error: 'Слишком много неверных попыток. Повторите через 15 минут.' }, 429);
      }

      const passwordClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: passwordError } = await passwordClient.auth.signInWithPassword({
        email: user.email,
        password,
      });
      await passwordClient.auth.signOut({ scope: 'local' });
      if (passwordError) {
        await recordAttempt({
          login,
          userId: user.id,
          stage: 'password',
          outcome: 'failed',
          reason: 'Неверный пароль при восстановлении резервной копии',
        });
        await admin.from('audit_logs').insert({
          actor_id: user.id,
          target_user_id: user.id,
          event_type: 'backup.restore_failed',
          severity: 'warning',
          entity_type: 'backup',
          entity_id: user.id,
          details: {
            reason: 'Неверный пароль',
            ip_address: metadata.ipAddress,
            user_agent: metadata.userAgent,
          },
        });
        return json({ error: 'Неверный пароль.' }, 403);
      }

      await admin.from('audit_logs').insert({
        actor_id: user.id,
        target_user_id: user.id,
        event_type: 'backup.restore_authorized',
        severity: 'warning',
        entity_type: 'backup',
        entity_id: user.id,
        details: {
          method: 'current_password',
          ip_address: metadata.ipAddress,
          user_agent: metadata.userAgent,
        },
      });
      return json({ success: true });
    }

    if (action === 'authorize-calendar-reset') {
      const authorization = request.headers.get('Authorization') ?? '';
      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: userData } = await userClient.auth.getUser();
      const user = userData.user;
      if (!user?.email) return json({ error: 'Требуется вход в аккаунт.' }, 401);

      const { data: verifiedSession } = await userClient.rpc('current_session_is_verified');
      if (!verifiedSession) {
        return json({ error: 'Требуется подтверждённая сессия.' }, 403);
      }

      const password = String(body.password || '');
      if (!password) return json({ error: 'Введите текущий пароль.' }, 400);
      const login = user.email.toLowerCase();
      if (await isTemporarilyBlocked(login)) {
        await recordAttempt({
          login,
          userId: user.id,
          stage: 'password',
          outcome: 'blocked',
          reason: 'Слишком много попыток подтверждения сброса календаря',
        });
        return json({ error: 'Слишком много неверных попыток. Повторите через 15 минут.' }, 429);
      }
      const passwordClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: passwordError } = await passwordClient.auth.signInWithPassword({
        email: user.email,
        password,
      });
      await passwordClient.auth.signOut({ scope: 'local' });
      if (passwordError) {
        await recordAttempt({
          login,
          userId: user.id,
          stage: 'password',
          outcome: 'failed',
          reason: 'Неверный пароль при сбросе календаря',
        });
        return json({ error: 'Неверный пароль.' }, 403);
      }

      await admin.from('audit_logs').insert({
        actor_id: user.id,
        target_user_id: user.id,
        event_type: 'calendar.reset',
        severity: 'warning',
        entity_type: 'calendar',
        entity_id: user.id,
        details: {
          method: 'current_password',
          ip_address: metadata.ipAddress,
          user_agent: metadata.userAgent,
        },
      });
      return json({ success: true });
    }

    if (action === 'start') {
      const login = String(body.login || body.email || '')
        .trim()
        .toLowerCase();
      const password = String(body.password || '');
      if (!login || !password) return json({ error: 'Укажите логин и пароль.' }, 400);

      const resolvedUserId = await resolveUserId(login);
      if (await isTemporarilyBlocked(login)) {
        await recordAttempt({
          login,
          userId: resolvedUserId,
          stage: 'password',
          outcome: 'blocked',
          reason: 'Слишком много неудачных попыток за 15 минут',
        });
        return json(
          { error: 'Слишком много неудачных попыток. Повторите вход через 15 минут.' },
          429,
        );
      }

      let email = login;
      if (!login.includes('@')) {
        const { data: profile } = await admin
          .from('user_profiles')
          .select('user_id')
          .eq('username', login)
          .maybeSingle();
        if (!profile) {
          await recordAttempt({
            login,
            userId: null,
            stage: 'password',
            outcome: 'failed',
            reason: 'Пользователь не найден',
          });
          return json({ error: 'Неверный логин или пароль.' }, 400);
        }
        const { data: account } = await admin.auth.admin.getUserById(profile.user_id);
        email = account.user?.email?.toLowerCase() ?? '';
      }
      if (!email) {
        await recordAttempt({
          login,
          userId: resolvedUserId,
          stage: 'password',
          outcome: 'failed',
          reason: 'Почта аккаунта не найдена',
        });
        return json({ error: 'Неверный логин или пароль.' }, 400);
      }

      const passwordClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: passwordData, error: passwordError } =
        await passwordClient.auth.signInWithPassword({ email, password });
      if (passwordError || !passwordData.user) {
        await recordAttempt({
          login,
          userId: resolvedUserId,
          stage: 'password',
          outcome: 'failed',
          reason: 'Неверный пароль',
        });
        return json({ error: 'Неверная почта или пароль.' }, 400);
      }

      await recordAttempt({
        login,
        userId: passwordData.user.id,
        stage: 'password',
        outcome: 'success',
        reason: 'Пароль подтверждён, ожидается OTP',
      });

      const expiresAt = new Date(Date.now() + 10 * 60_000).toISOString();
      const { error: challengeError } = await admin.from('auth_login_challenges').upsert({
        user_id: passwordData.user.id,
        email,
        expires_at: expiresAt,
        created_at: new Date().toISOString(),
      });
      await passwordClient.auth.signOut({ scope: 'local' });
      if (challengeError) return json({ error: 'Не удалось создать подтверждение входа.' }, 500);

      const otpClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error: otpError } = await otpClient.auth.signInWithOtp({
        email,
        options: { shouldCreateUser: false },
      });
      if (otpError) {
        await admin.from('auth_login_challenges').delete().eq('user_id', passwordData.user.id);
        return json({ error: 'Не удалось отправить код. Попробуйте позже.' }, 400);
      }
      return json({ success: true, expiresIn: 600, email });
    }

    if (action === 'otp-failed') {
      const login = String(body.email || '')
        .trim()
        .toLowerCase();
      if (!login) return json({ success: true });
      await recordAttempt({
        login,
        userId: await resolveUserId(login),
        stage: 'otp',
        outcome: 'failed',
        reason: 'Неверный или истёкший одноразовый код',
      });
      return json({ success: true });
    }

    if (action === 'complete') {
      const authorization = request.headers.get('Authorization') ?? '';
      const session = sessionIdFromJwt(authorization);
      if (!session) return json({ error: 'Сессия подтверждения не найдена.' }, 401);

      const userClient = createClient(url, anonKey, {
        global: { headers: { Authorization: authorization } },
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data } = await userClient.auth.getUser();
      if (!data.user) return json({ error: 'Сессия подтверждения недействительна.' }, 401);

      const { data: challenge } = await admin
        .from('auth_login_challenges')
        .select('expires_at')
        .eq('user_id', data.user.id)
        .gt('expires_at', new Date().toISOString())
        .maybeSingle();
      if (!challenge) {
        return json({ error: 'Сначала подтвердите пароль и запросите новый код.' }, 403);
      }

      const { error } = await admin.from('verified_auth_sessions').upsert({
        session_id: session,
        user_id: data.user.id,
        verified_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 30 * 86_400_000).toISOString(),
      });
      if (error) return json({ error: 'Не удалось завершить подтверждение входа.' }, 500);
      await admin.from('auth_login_challenges').delete().eq('user_id', data.user.id);
      await recordAttempt({
        login: data.user.email?.toLowerCase() ?? data.user.id,
        userId: data.user.id,
        stage: 'session',
        outcome: 'success',
        reason: 'Пароль и OTP подтверждены',
      });
      return json({ success: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch {
    return json({ error: 'Не удалось выполнить подтверждение входа.' }, 500);
  }
});
