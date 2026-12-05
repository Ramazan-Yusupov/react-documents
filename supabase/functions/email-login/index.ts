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

  try {
    const body = await request.json();
    const action = String(body.action || '');

    if (action === 'start') {
      const login = String(body.login || body.email || '')
        .trim()
        .toLowerCase();
      const password = String(body.password || '');
      if (!login || !password) return json({ error: 'Укажите логин и пароль.' }, 400);

      let email = login;
      if (!login.includes('@')) {
        const { data: profile } = await admin
          .from('user_profiles')
          .select('user_id')
          .eq('username', login)
          .maybeSingle();
        if (!profile) return json({ error: 'Неверный логин или пароль.' }, 400);
        const { data: account } = await admin.auth.admin.getUserById(profile.user_id);
        email = account.user?.email?.toLowerCase() ?? '';
      }
      if (!email) return json({ error: 'Неверный логин или пароль.' }, 400);

      const passwordClient = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { data: passwordData, error: passwordError } =
        await passwordClient.auth.signInWithPassword({ email, password });
      if (passwordError || !passwordData.user) {
        return json({ error: 'Неверная почта или пароль.' }, 400);
      }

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
      await admin.from('audit_logs').insert({
        actor_id: data.user.id,
        target_user_id: data.user.id,
        event_type: 'auth.login_verified',
        severity: 'info',
        entity_type: 'auth_session',
        entity_id: session,
        details: { method: 'password_email_otp' },
      });
      return json({ success: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch {
    return json({ error: 'Не удалось выполнить подтверждение входа.' }, 500);
  }
});
