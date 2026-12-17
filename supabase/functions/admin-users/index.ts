import { createClient } from 'npm:@supabase/supabase-js@2';
import { AwsClient } from 'npm:aws4fetch@1.0.20';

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

function primaryS3Client() {
  const rawEndpoint = Deno.env.get('STORAGE_S3_ENDPOINT');
  const region = Deno.env.get('STORAGE_S3_REGION');
  const accessKeyId = Deno.env.get('STORAGE_S3_ACCESS_KEY_ID');
  const secretAccessKey = Deno.env.get('STORAGE_S3_SECRET_ACCESS_KEY');
  const bucket = Deno.env.get('STORAGE_S3_BUCKET');
  if (!rawEndpoint || !region || !accessKeyId || !secretAccessKey || !bucket) return null;
  return {
    aws: new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region }),
    endpoint: rawEndpoint.replace(/\/$/, '').startsWith('http')
      ? rawEndpoint.replace(/\/$/, '')
      : `https://${rawEndpoint.replace(/\/$/, '')}`,
    bucket,
  };
}

function primaryS3ObjectUrl(config: NonNullable<ReturnType<typeof primaryS3Client>>, path: string) {
  return new URL(
    `${config.endpoint}/${config.bucket}/${path.split('/').map(encodeURIComponent).join('/')}`,
  );
}

const encoder = new TextEncoder();

function toBase64Url(value: Uint8Array | string) {
  const bytes = typeof value === 'string' ? encoder.encode(value) : value;
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

function fromBase64Url(value: string) {
  const base64 = value
    .replaceAll('-', '+')
    .replaceAll('_', '/')
    .padEnd(Math.ceil(value.length / 4) * 4, '=');
  return atob(base64);
}

async function signActivation(payload: string, secret: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  return toBase64Url(
    new Uint8Array(await crypto.subtle.sign('HMAC', key, encoder.encode(payload))),
  );
}

async function createActivationToken(userId: string, secret: string) {
  const expiresAt = Date.now() + 15 * 60 * 1000;
  const payload = toBase64Url(JSON.stringify({ userId, expiresAt }));
  return { token: `${payload}.${await signActivation(payload, secret)}`, expiresAt };
}

async function verifyActivationToken(token: unknown, userId: string, secret: string) {
  if (typeof token !== 'string') return false;
  const [payload, signature, extra] = token.split('.');
  if (!payload || !signature || extra) return false;
  const expected = await signActivation(payload, secret);
  const expectedBytes = encoder.encode(expected);
  const actualBytes = encoder.encode(signature);
  if (expectedBytes.length !== actualBytes.length) return false;
  let difference = 0;
  for (let index = 0; index < expectedBytes.length; index += 1) {
    difference |= expectedBytes[index] ^ actualBytes[index];
  }
  if (difference !== 0) return false;
  try {
    const data = JSON.parse(fromBase64Url(payload));
    return data.userId === userId && Number(data.expiresAt) > Date.now();
  } catch {
    return false;
  }
}

async function hashAccessCode(code: string, salt: string, pepper: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(`${code}:${pepper}`),
    'PBKDF2',
    false,
    ['deriveBits'],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', hash: 'SHA-256', salt: encoder.encode(salt), iterations: 120_000 },
    key,
    256,
  );
  return toBase64Url(new Uint8Array(bits));
}

function safeEqual(left: string, right: string) {
  const leftBytes = encoder.encode(left);
  const rightBytes = encoder.encode(right);
  if (leftBytes.length !== rightBytes.length) return false;
  let difference = 0;
  for (let index = 0; index < leftBytes.length; index += 1)
    difference |= leftBytes[index] ^ rightBytes[index];
  return difference === 0;
}

type AuditNotificationRow = {
  id: number;
  actor_id: string | null;
  target_user_id: string | null;
  event_type: string;
  severity: string;
  entity_type?: string | null;
  entity_id?: string | null;
  details?: Record<string, unknown> | null;
  created_at: string;
  [key: string]: unknown;
};

function notificationFingerprint(log: AuditNotificationRow) {
  const details = log.details ?? {};
  const distinguishingDetails = {
    file_id: details.file_id ?? null,
    material_id: details.material_id ?? null,
    login: details.login ?? null,
    stage: details.stage ?? null,
    target_email: details.target_email ?? null,
  };
  return JSON.stringify([
    log.event_type,
    log.severity,
    log.actor_id,
    log.target_user_id,
    log.entity_type,
    log.entity_id,
    distinguishingDetails,
  ]);
}

function collapseAuditNotifications(rows: AuditNotificationRow[]) {
  const windowMs = 5 * 60 * 1000;
  const groups = new Map<
    string,
    { latest: AuditNotificationRow; firstOccurrenceAt: string; repeatCount: number }
  >();

  for (const row of rows) {
    const timestamp = new Date(row.created_at).getTime();
    const bucket = Number.isFinite(timestamp) ? Math.floor(timestamp / windowMs) : row.id;
    const key = `${notificationFingerprint(row)}:${bucket}`;
    const group = groups.get(key);
    if (group) {
      group.repeatCount += 1;
      group.firstOccurrenceAt = row.created_at;
    } else {
      groups.set(key, { latest: row, firstOccurrenceAt: row.created_at, repeatCount: 1 });
    }
  }

  return [...groups.values()]
    .map(({ latest, firstOccurrenceAt, repeatCount }) => ({
      ...latest,
      notification_repeat_count: repeatCount,
      notification_first_occurrence_at: firstOccurrenceAt,
    }))
    .sort((left, right) => right.created_at.localeCompare(left.created_at));
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  const url = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const superadminSecret =
    Deno.env.get('SUPERADMIN_ACTION_CODE') ?? Deno.env.get('ADMIN_SELF_REVEAL_CODE');
  if (!authorization || !url || !anonKey || !serviceKey)
    return json({ error: 'Unauthorized' }, 401);

  const userClient = createClient(url, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const admin = createClient(url, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData } = await userClient.auth.getUser();
  const actor = authData.user;
  if (!actor) return json({ error: 'Unauthorized' }, 401);

  const { data: verifiedSession } = await userClient.rpc('current_session_is_verified');
  if (!verifiedSession) {
    return json({ error: 'Требуется подтверждение входа кодом из письма.' }, 403);
  }

  const { data: actorAccess } = await admin
    .from('user_roles')
    .select('role,status')
    .eq('user_id', actor.id)
    .single();
  if (
    !actorAccess ||
    actorAccess.status !== 'active' ||
    !['admin', 'superadmin'].includes(actorAccess.role)
  ) {
    return json({ error: 'Доступ разрешён только администраторам.' }, 403);
  }

  const writeAudit = async (
    eventType: string,
    targetUserId: string | null,
    severity: 'info' | 'warning' | 'critical',
    details: Record<string, unknown>,
  ) => {
    await admin.from('audit_logs').insert({
      actor_id: actor.id,
      target_user_id: targetUserId,
      event_type: eventType,
      severity,
      entity_type: 'user',
      entity_id: targetUserId,
      details,
    });
  };

  try {
    const body = await request.json();
    const action = body.action as string;
    const tokenSecret = superadminSecret ?? serviceKey;
    const activated = await verifyActivationToken(body.activationToken, actor.id, tokenSecret);
    const superadminActivated = actorAccess.role === 'superadmin' && activated;

    if (action === 'verify-admin-password') {
      const password = String(body.password || '');
      if (!actor.email || !password) return json({ error: 'Введите текущий пароль.' }, 400);
      const verifier = createClient(url, anonKey, {
        auth: { autoRefreshToken: false, persistSession: false },
      });
      const { error } = await verifier.auth.signInWithPassword({ email: actor.email, password });
      if (error) {
        await writeAudit('admin.code_password_failed', actor.id, 'warning', {});
        return json({ error: 'Неверный пароль.' }, 403);
      }
      const setup = await createActivationToken(actor.id, `${tokenSecret}:setup-code`);
      return json({ setupToken: setup.token, expiresAt: setup.expiresAt });
    }

    if (action === 'set-admin-code') {
      const allowed = await verifyActivationToken(
        body.setupToken,
        actor.id,
        `${tokenSecret}:setup-code`,
      );
      if (!allowed) return json({ error: 'Подтверждение пароля истекло. Повторите ещё раз.' }, 403);
      const code = String(body.code || '').trim();
      if (!/^\d{6,12}$/.test(code))
        return json({ error: 'Код должен содержать от 6 до 12 цифр.' }, 400);
      const salt = crypto.randomUUID();
      const codeHash = await hashAccessCode(code, salt, tokenSecret);
      const { error } = await admin.from('admin_access_codes').upsert({
        user_id: actor.id,
        code_salt: salt,
        code_hash: codeHash,
        updated_at: new Date().toISOString(),
      });
      if (error) return json({ error: error.message }, 400);
      await writeAudit('admin.code_updated', actor.id, 'warning', {});
      return json({ success: true });
    }

    if (action === 'activate-superadmin' || action === 'reveal-navigation') {
      const { data: savedCode } = await admin
        .from('admin_access_codes')
        .select('code_salt,code_hash')
        .eq('user_id', actor.id)
        .maybeSingle();
      if (!savedCode) return json({ error: 'Сначала задайте персональный код в настройках.' }, 403);
      const code = String(body.code || body.revealCode || '').trim();
      const candidate = await hashAccessCode(code, savedCode.code_salt, tokenSecret);
      if (!safeEqual(candidate, savedCode.code_hash)) {
        await writeAudit('admin.activation_failed', actor.id, 'warning', {});
        return json({ error: 'Неверный код администратора.' }, 403);
      }
      const activation = await createActivationToken(actor.id, tokenSecret);
      await writeAudit('admin.activated', actor.id, 'warning', {
        expires_at: new Date(activation.expiresAt).toISOString(),
      });
      return json({
        revealed: true,
        activationToken: activation.token,
        expiresAt: activation.expiresAt,
      });
    }

    // Удаление подтверждается отдельным свежим персональным кодом ниже. Оно не должно
    // зависеть от 15-минутного токена, который мог истечь, пока страница была открыта.
    if (!activated && action !== 'delete')
      return json({ error: 'Введите персональный код администратора.' }, 403);

    if (action === 'notifications' || action === 'mark-notifications-read') {
      if (action === 'mark-notifications-read') {
        const readAt = new Date().toISOString();
        const { error } = await admin.from('admin_notification_state').upsert({
          user_id: actor.id,
          last_read_at: readAt,
          updated_at: readAt,
        });
        if (error) return json({ error: error.message }, 400);
        return json({ success: true, lastReadAt: readAt, unreadCount: 0 });
      }

      const { data: state } = await admin
        .from('admin_notification_state')
        .select('last_read_at')
        .eq('user_id', actor.id)
        .maybeSingle();
      const lastReadAt = state?.last_read_at ?? '1970-01-01T00:00:00.000Z';
      const { data, error } = await admin
        .from('audit_logs')
        .select('*')
        .in('severity', ['warning', 'error', 'critical'])
        .order('created_at', { ascending: false })
        .limit(200);
      if (error) return json({ error: error.message }, 400);
      const { data: superRows } = await admin
        .from('user_roles')
        .select('user_id')
        .eq('role', 'superadmin');
      const superIds = new Set((superRows ?? []).map((row) => row.user_id));
      const visibleNotifications = superadminActivated
        ? (data ?? [])
        : (data ?? []).filter(
            (log) => !superIds.has(log.actor_id ?? '') && !superIds.has(log.target_user_id ?? ''),
          );
      const notifications = collapseAuditNotifications(
        visibleNotifications as AuditNotificationRow[],
      );
      return json({
        notifications,
        lastReadAt,
        unreadCount: notifications.filter((log) => log.created_at > lastReadAt).length,
      });
    }

    if (action === 'stats') {
      const { data, error } = await admin.rpc('admin_system_stats_private', {
        include_superadmin: superadminActivated,
      });
      if (error) return json({ error: error.message }, 400);
      return json({ stats: data });
    }

    if (action === 'dashboard-analytics') {
      const requestedPeriod = Number(body.periodDays);
      const periodDays = [7, 30, 90].includes(requestedPeriod) ? requestedPeriod : 30;
      const { data, error } = await admin.rpc('admin_dashboard_analytics_private', {
        include_superadmin: superadminActivated,
        period_days: periodDays,
      });
      if (error) return json({ error: error.message }, 400);
      return json({ analytics: data });
    }

    if (action === 'list') {
      const page = Math.max(1, Number(body.page) || 1);
      const perPage = Math.min(100, Math.max(1, Number(body.perPage) || 50));
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage });
      if (error) return json({ error: error.message }, 400);
      const ids = data.users.map((user) => user.id);
      const { data: roles } = ids.length
        ? await admin
            .from('user_roles')
            .select('user_id,role,status,banned_until,ban_reason')
            .in('user_id', ids)
        : { data: [] };
      const roleMap = new Map((roles ?? []).map((row) => [row.user_id, row]));
      const { data: quotas } = ids.length
        ? await admin
            .from('account_quotas')
            .select(
              'user_id,material_storage_limit_bytes,max_file_size_bytes,monthly_conversion_limit',
            )
            .in('user_id', ids)
        : { data: [] };
      const quotaMap = new Map((quotas ?? []).map((row) => [row.user_id, row]));
      const { data: featureRows } = ids.length
        ? await admin
            .from('user_feature_access')
            .select('user_id,feature_key,enabled')
            .in('user_id', ids)
            .eq('enabled', true)
        : { data: [] };
      const featureMap = new Map<string, string[]>();
      for (const row of featureRows ?? []) {
        featureMap.set(row.user_id, [...(featureMap.get(row.user_id) ?? []), row.feature_key]);
      }
      const visibleUsers = data.users.filter((user) => {
        const role = roleMap.get(user.id)?.role ?? 'user';
        if (role !== 'superadmin') return true;
        return superadminActivated && user.id === actor.id;
      });
      const { count: totalSuperadmins } = await admin
        .from('user_roles')
        .select('user_id', { count: 'exact', head: true })
        .eq('role', 'superadmin');
      const hiddenSuperadminCount = superadminActivated
        ? 0
        : (totalSuperadmins ?? 0);
      return json({
        users: visibleUsers.map((user) => ({
          id: user.id,
          email: user.email ?? 'Без email',
          createdAt: user.created_at,
          lastSignInAt: user.last_sign_in_at ?? null,
          role: roleMap.get(user.id)?.role ?? 'user',
          status: roleMap.get(user.id)?.status ?? 'active',
          bannedUntil: roleMap.get(user.id)?.banned_until ?? null,
          banReason: roleMap.get(user.id)?.ban_reason ?? null,
          materialStorageLimitBytes:
            quotaMap.get(user.id)?.material_storage_limit_bytes ?? 104_857_600,
          maxFileSizeBytes: quotaMap.get(user.id)?.max_file_size_bytes ?? 52_428_800,
          monthlyConversionLimit: quotaMap.get(user.id)?.monthly_conversion_limit ?? 20,
          featureAccess: featureMap.get(user.id) ?? [],
        })),
        page,
        total: Math.max(0, data.total - hiddenSuperadminCount),
        actorRole: actorAccess.role,
        actorId: actor.id,
        selfRevealed: superadminActivated,
      });
    }

    if (action === 'logs') {
      let query = admin
        .from('audit_logs')
        .select('*')
        .order('created_at', { ascending: false })
        .limit(200);
      if (body.targetUserId) query = query.eq('target_user_id', body.targetUserId);
      const { data, error } = await query;
      if (error) return json({ error: error.message }, 400);
      const { data: superRows } = await admin
        .from('user_roles')
        .select('user_id')
        .eq('role', 'superadmin');
      const superIds = new Set((superRows ?? []).map((row) => row.user_id));
      if (body.targetUserId && superIds.has(body.targetUserId) && !superadminActivated) {
        return json({ error: 'Данные SUPERADMIN скрыты.' }, 403);
      }
      const logs = superadminActivated
        ? (data ?? [])
        : (data ?? []).filter(
            (log) => !superIds.has(log.actor_id ?? '') && !superIds.has(log.target_user_id ?? ''),
          );
      return json({ logs, selfRevealed: superadminActivated });
    }

    const readOnlyFileAction = action === 'list-material-files' || action === 'material-file-url';
    const administrativePermissionByAction: Record<string, string> = {
      'set-quotas': 'admin_manage_quotas',
      'set-role': 'admin_manage_roles',
      ban: 'admin_ban_users',
      unban: 'admin_ban_users',
      delete: 'admin_delete_users',
    };
    if (actorAccess.role !== 'superadmin' && !readOnlyFileAction) {
      const requiredPermission = administrativePermissionByAction[action];
      if (!requiredPermission) {
        return json({ error: 'Это действие доступно только SUPERADMIN.' }, 403);
      }
      const { data: permission } = await admin
        .from('user_feature_access')
        .select('feature_key')
        .eq('user_id', actor.id)
        .eq('feature_key', requiredPermission)
        .eq('enabled', true)
        .maybeSingle();
      if (!permission) {
        return json({ error: 'SUPERADMIN не предоставил доступ к этому действию.' }, 403);
      }
    }

    if (!activated) {
      return json({ error: 'Подтвердите действие кодом SUPERADMIN.' }, 403);
    }

    const targetUserId = String(body.targetUserId || '');
    if (!targetUserId) return json({ error: 'Пользователь не указан.' }, 400);
    if (targetUserId === actor.id)
      return json({ error: 'Нельзя выполнить это действие со своим аккаунтом.' }, 400);
    const { data: targetAccess } = await admin
      .from('user_roles')
      .select('role,status')
      .eq('user_id', targetUserId)
      .single();
    if (!targetAccess) return json({ error: 'Пользователь не найден.' }, 404);
    if (targetAccess.role === 'superadmin')
      return json({ error: 'SUPERADMIN защищён от изменений.' }, 403);
    if (targetAccess.role === 'admin' && actorAccess.role !== 'superadmin') {
      return json({ error: 'Только SUPERADMIN может управлять администраторами.' }, 403);
    }
    const { data: targetAuth } = await admin.auth.admin.getUserById(targetUserId);
    const targetEmail = targetAuth.user?.email ?? null;

    if (action === 'set-feature-access') {
      if (actorAccess.role !== 'superadmin') {
        return json({ error: 'Только SUPERADMIN выдаёт персональные доступы.' }, 403);
      }
      const allowedFeatures = new Set([
        'conversion',
        'subscriptions',
        'test_today',
        'admin_ban_users',
        'admin_manage_quotas',
        'admin_delete_users',
        'admin_manage_roles',
      ]);
      const administrativeFeatures = new Set([
        'admin_ban_users',
        'admin_manage_quotas',
        'admin_delete_users',
        'admin_manage_roles',
      ]);
      const requestedFeatures = Array.isArray(body.features)
        ? [...new Set(body.features.map(String))].filter((feature) => allowedFeatures.has(feature))
        : [];
      if (requestedFeatures.length !== (Array.isArray(body.features) ? body.features.length : 0)) {
        return json({ error: 'Передан неизвестный доступ.' }, 400);
      }
      const { data: previousRows } = await admin
        .from('user_feature_access')
        .select('feature_key')
        .eq('user_id', targetUserId)
        .eq('enabled', true);
      if (
        targetAccess.role !== 'admin' &&
        requestedFeatures.some((feature) => administrativeFeatures.has(feature))
      ) {
        return json({ error: 'Управляющие права можно выдавать только роли ADMIN.' }, 400);
      }
      const previousFeatures = new Set((previousRows ?? []).map((row) => row.feature_key));
      if (
        requestedFeatures.includes('admin_delete_users') &&
        !previousFeatures.has('admin_delete_users')
      ) {
        const passwordConfirmed = await verifyActivationToken(
          body.sensitiveGrantToken,
          actor.id,
          `${tokenSecret}:setup-code`,
        );
        if (!passwordConfirmed) {
          return json(
            { error: 'Подтвердите пароль SUPERADMIN для выдачи права удаления.' },
            403,
          );
        }
      }
      const { error: deleteError } = await admin
        .from('user_feature_access')
        .delete()
        .eq('user_id', targetUserId);
      if (deleteError) return json({ error: deleteError.message }, 400);
      if (requestedFeatures.length) {
        const { error: insertError } = await admin.from('user_feature_access').insert(
          requestedFeatures.map((feature) => ({
            user_id: targetUserId,
            feature_key: feature,
            enabled: true,
            granted_by: actor.id,
          })),
        );
        if (insertError) return json({ error: insertError.message }, 400);
      }
      await writeAudit('user.feature_access_changed', targetUserId, 'warning', {
        target_email: targetEmail,
        previous_features: (previousRows ?? []).map((row) => row.feature_key),
        features: requestedFeatures,
      });
      return json({ success: true, features: requestedFeatures });
    }

    if (action === 'list-material-files') {
      const reason = String(body.reason || '')
        .trim()
        .slice(0, 500);
      if (reason.length < 5) return json({ error: 'Укажите причину просмотра файлов.' }, 400);
      const page = Math.max(1, Number(body.page) || 1);
      const perPage = Math.min(200, Math.max(1, Number(body.perPage) || 100));
      const from = (page - 1) * perPage;
      const {
        data: rows,
        error,
        count,
      } = await admin
        .from('material_files')
        .select('id,material_id,day_number,original_name,mime_type,size_bytes,created_at', {
          count: 'exact',
        })
        .eq('user_id', targetUserId)
        .order('created_at', { ascending: false })
        .range(from, from + perPage - 1);
      if (error) return json({ error: error.message }, 400);

      const { data: planRow } = await admin
        .from('account_plans')
        .select('payload')
        .eq('user_id', targetUserId)
        .maybeSingle();
      const payload = planRow?.payload as Record<string, unknown> | undefined;
      const plan = payload?.plan as Record<string, unknown> | undefined;
      const template = plan?.template as Record<string, unknown> | undefined;
      const templateDays = Array.isArray(template?.days) ? template.days : [];
      const overrides =
        plan?.dayOverrides && typeof plan.dayOverrides === 'object'
          ? (plan.dayOverrides as Record<string, unknown>)
          : {};
      const calendarStartDate =
        typeof plan?.calendarStartDate === 'string' ? plan.calendarStartDate : null;
      const materialMap = new Map<
        string,
        { materialTitle: string | null; groupTitle: string | null }
      >();
      for (const templateDay of templateDays) {
        if (!templateDay || typeof templateDay !== 'object') continue;
        const sourceDay = templateDay as Record<string, unknown>;
        const dayNumber = Number(sourceDay.day);
        const day =
          overrides[String(dayNumber)] && typeof overrides[String(dayNumber)] === 'object'
            ? (overrides[String(dayNumber)] as Record<string, unknown>)
            : sourceDay;
        const groups = Array.isArray(day.groups) ? day.groups : [];
        const groupTitles = new Map<string, string>();
        for (const group of groups) {
          if (!group || typeof group !== 'object') continue;
          const value = group as Record<string, unknown>;
          if (typeof value.id === 'string' && typeof value.title === 'string') {
            groupTitles.set(value.id, value.title);
          }
        }
        const tasks = Array.isArray(day.tasks) ? day.tasks : [];
        for (const task of tasks) {
          if (!task || typeof task !== 'object') continue;
          const value = task as Record<string, unknown>;
          if (typeof value.id !== 'string') continue;
          materialMap.set(`${dayNumber}:${value.id}`, {
            materialTitle: typeof value.title === 'string' ? value.title : null,
            groupTitle:
              typeof value.groupId === 'string' ? (groupTitles.get(value.groupId) ?? null) : null,
          });
        }
      }

      const dateForDay = (dayNumber: number) => {
        if (!calendarStartDate) return null;
        const parts = calendarStartDate.split('-').map(Number);
        if (parts.length !== 3 || parts.some((value) => !Number.isFinite(value))) return null;
        const date = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2] + dayNumber - 1));
        return date.toISOString().slice(0, 10);
      };
      const files = (rows ?? []).map((row) => {
        const context = materialMap.get(`${row.day_number}:${row.material_id}`);
        return {
          id: row.id,
          materialId: row.material_id,
          materialTitle: context?.materialTitle ?? null,
          groupTitle: context?.groupTitle ?? null,
          day: row.day_number,
          dayDate: dateForDay(row.day_number),
          name: row.original_name,
          type: row.mime_type,
          size: Number(row.size_bytes),
          createdAt: row.created_at,
        };
      });
      await writeAudit('admin.user_files_opened', targetUserId, 'warning', {
        target_email: targetEmail,
        reason,
        visible_files: files.length,
        total_files: count ?? files.length,
        page,
      });
      return json({ files, page, total: count ?? files.length });
    }

    if (action === 'material-file-url') {
      const reason = String(body.reason || '')
        .trim()
        .slice(0, 500);
      if (reason.length < 5) return json({ error: 'Укажите причину просмотра файла.' }, 400);
      const fileId = String(body.fileId || '');
      if (!fileId) return json({ error: 'Файл не указан.' }, 400);
      const { data: file, error: fileError } = await admin
        .from('material_files')
        .select(
          'id,original_name,mime_type,size_bytes,storage_path,storage_provider,material_id,day_number',
        )
        .eq('id', fileId)
        .eq('user_id', targetUserId)
        .maybeSingle();
      if (fileError) return json({ error: fileError.message }, 400);
      if (!file) return json({ error: 'Файл не найден или уже удалён.' }, 404);
      const download = body.download === true;
      let signedUrl: string;
      if (file.storage_provider === 's3_primary') {
        const config = primaryS3Client();
        if (!config) return json({ error: 'Основное S3-хранилище не настроено.' }, 503);
        const objectUrl = primaryS3ObjectUrl(config, file.storage_path);
        objectUrl.searchParams.set('X-Amz-Expires', '120');
        if (download)
          objectUrl.searchParams.set(
            'response-content-disposition',
            `attachment; filename*=UTF-8''${encodeURIComponent(file.original_name)}`,
          );
        const signed = await config.aws.sign(objectUrl, {
          method: 'GET',
          aws: { signQuery: true },
        });
        signedUrl = signed.url;
      } else {
        const storage = admin.storage.from('material-files');
        const { data: signed, error: signedError } = download
          ? await storage.createSignedUrl(file.storage_path, 120, { download: file.original_name })
          : await storage.createSignedUrl(file.storage_path, 120);
        if (signedError || !signed?.signedUrl)
          return json({ error: signedError?.message || 'Не удалось открыть файл.' }, 400);
        signedUrl = signed.signedUrl;
      }
      await writeAudit(
        download ? 'admin.user_file_downloaded' : 'admin.user_file_viewed',
        targetUserId,
        'warning',
        {
          target_email: targetEmail,
          reason,
          file_id: file.id,
          file_name: file.original_name,
          mime_type: file.mime_type,
          size_bytes: Number(file.size_bytes),
          material_id: file.material_id,
          day_number: file.day_number,
        },
      );
      return json({ url: signedUrl, expiresIn: 120 });
    }

    if (action === 'set-quotas') {
      const materialStorageLimitBytes = Number(body.materialStorageLimitBytes);
      const maxFileSizeBytes = Number(body.maxFileSizeBytes);
      const monthlyConversionLimit = Number(body.monthlyConversionLimit);
      if (
        !Number.isSafeInteger(materialStorageLimitBytes) ||
        materialStorageLimitBytes < 52_428_800 ||
        materialStorageLimitBytes > 1_099_511_627_776 ||
        !Number.isSafeInteger(maxFileSizeBytes) ||
        maxFileSizeBytes < 1_048_576 ||
        maxFileSizeBytes > 524_288_000 ||
        maxFileSizeBytes > materialStorageLimitBytes ||
        !Number.isSafeInteger(monthlyConversionLimit) ||
        monthlyConversionLimit < 0 ||
        monthlyConversionLimit > 10_000
      ) {
        return json({ error: 'Указаны недопустимые лимиты.' }, 400);
      }
      const { data: previous } = await admin
        .from('account_quotas')
        .select('material_storage_limit_bytes,max_file_size_bytes,monthly_conversion_limit')
        .eq('user_id', targetUserId)
        .maybeSingle();
      const { error } = await admin.from('account_quotas').upsert({
        user_id: targetUserId,
        material_storage_limit_bytes: materialStorageLimitBytes,
        max_file_size_bytes: maxFileSizeBytes,
        monthly_conversion_limit: monthlyConversionLimit,
        updated_at: new Date().toISOString(),
      });
      if (error) return json({ error: error.message }, 400);
      await writeAudit('user.quotas_changed', targetUserId, 'warning', {
        target_email: targetEmail,
        previous,
        material_storage_limit_bytes: materialStorageLimitBytes,
        max_file_size_bytes: maxFileSizeBytes,
        monthly_conversion_limit: monthlyConversionLimit,
      });
      return json({ success: true });
    }

    if (action === 'set-role') {
      const role = body.role === 'admin' ? 'admin' : body.role === 'user' ? 'user' : null;
      if (!role) return json({ error: 'Недопустимая роль.' }, 400);
      const { error } = await admin
        .from('user_roles')
        .update({ role, updated_at: new Date().toISOString() })
        .eq('user_id', targetUserId);
      if (error) return json({ error: error.message }, 400);
      if (role === 'user') {
        const { error: revokeError } = await admin
          .from('user_feature_access')
          .delete()
          .eq('user_id', targetUserId)
          .in('feature_key', [
            'admin_ban_users',
            'admin_manage_quotas',
            'admin_delete_users',
            'admin_manage_roles',
          ]);
        if (revokeError) return json({ error: revokeError.message }, 400);
      }
      await writeAudit('user.role_changed', targetUserId, 'warning', {
        target_email: targetEmail,
        previous_role: targetAccess.role,
        new_role: role,
      });
      return json({ success: true });
    }

    if (action === 'ban') {
      const days = Math.min(3650, Math.max(1, Number(body.days) || 3650));
      const reason = String(body.reason || '')
        .trim()
        .slice(0, 500);
      if (!reason) return json({ error: 'Укажите причину блокировки.' }, 400);
      const { error: authError } = await admin.auth.admin.updateUserById(targetUserId, {
        ban_duration: `${days * 24}h`,
      });
      if (authError) return json({ error: authError.message }, 400);
      const bannedUntil = new Date(Date.now() + days * 86_400_000).toISOString();
      await admin
        .from('user_roles')
        .update({
          status: 'banned',
          banned_until: bannedUntil,
          ban_reason: reason,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', targetUserId);
      await admin
        .from('trusted_auth_devices')
        .update({ revoked_at: new Date().toISOString() })
        .eq('user_id', targetUserId)
        .is('revoked_at', null);
      await writeAudit('user.banned', targetUserId, 'warning', {
        target_email: targetEmail,
        reason,
        days,
        banned_until: bannedUntil,
      });
      return json({ success: true });
    }

    if (action === 'unban') {
      const { error: authError } = await admin.auth.admin.updateUserById(targetUserId, {
        ban_duration: 'none',
      });
      if (authError) return json({ error: authError.message }, 400);
      await admin
        .from('user_roles')
        .update({
          status: 'active',
          banned_until: null,
          ban_reason: null,
          updated_at: new Date().toISOString(),
        })
        .eq('user_id', targetUserId);
      await writeAudit('user.unbanned', targetUserId, 'info', { target_email: targetEmail });
      return json({ success: true });
    }

    if (action === 'delete') {
      const { data: savedCode } = await admin
        .from('admin_access_codes')
        .select('code_salt,code_hash')
        .eq('user_id', actor.id)
        .maybeSingle();
      const adminCode = String(body.adminCode || '').trim();
      const codeMatches = savedCode
        ? safeEqual(
            await hashAccessCode(adminCode, savedCode.code_salt, tokenSecret),
            savedCode.code_hash,
          )
        : false;
      if (!codeMatches) {
        await writeAudit('user.delete_confirmation_failed', targetUserId, 'warning', {
          target_email: targetEmail,
        });
        return json({ error: 'Неверный персональный код администратора.' }, 403);
      }
      const materialRows = await admin
        .from('material_files')
        .select('storage_path,storage_provider,preview_storage_path')
        .eq('user_id', targetUserId);
      const conversionRows = await admin
        .from('conversion_jobs')
        .select('input_storage_path,output_storage_path')
        .eq('user_id', targetUserId);
      const backupRows = await admin
        .from('backup_archives')
        .select('storage_path')
        .eq('user_id', targetUserId);
      const profileRow = await admin
        .from('user_profiles')
        .select('avatar_path')
        .eq('user_id', targetUserId)
        .maybeSingle();
      const materialPaths = (materialRows.data ?? [])
        .filter((row) => row.storage_provider !== 's3_primary')
        .flatMap((row) => [row.storage_path, row.preview_storage_path].filter(Boolean) as string[]);
      const primaryS3Paths = (materialRows.data ?? [])
        .filter((row) => row.storage_provider === 's3_primary')
        .map((row) => row.storage_path);
      const conversionPaths = (conversionRows.data ?? []).flatMap(
        (row) => [row.input_storage_path, row.output_storage_path].filter(Boolean) as string[],
      );
      const backupPaths = (backupRows.data ?? [])
        .map((row) => row.storage_path)
        .filter(Boolean) as string[];
      const avatarPaths = profileRow.data?.avatar_path ? [profileRow.data.avatar_path] : [];
      for (let index = 0; index < materialPaths.length; index += 100) {
        await admin.storage.from('material-files').remove(materialPaths.slice(index, index + 100));
      }
      const primaryS3 = primaryS3Client();
      if (primaryS3) {
        await Promise.all(
          primaryS3Paths.map((path) =>
            primaryS3.aws.fetch(primaryS3ObjectUrl(primaryS3, path), { method: 'DELETE' }),
          ),
        );
      }
      for (let index = 0; index < conversionPaths.length; index += 100) {
        await admin.storage
          .from('conversion-files')
          .remove(conversionPaths.slice(index, index + 100));
      }
      for (let index = 0; index < backupPaths.length; index += 100) {
        await admin.storage.from('backup-archives').remove(backupPaths.slice(index, index + 100));
      }
      if (avatarPaths.length) await admin.storage.from('profile-avatars').remove(avatarPaths);

      // Аудит должен сохраниться, но ссылки на auth.users не должны блокировать удаление.
      await admin.from('audit_logs').update({ actor_id: null }).eq('actor_id', targetUserId);
      await admin
        .from('audit_logs')
        .update({ target_user_id: null })
        .eq('target_user_id', targetUserId);

      const relatedTables = [
        'verified_auth_sessions',
        'trusted_auth_devices',
        'auth_login_challenges',
        'auth_login_attempts',
        'admin_notification_state',
        'admin_access_codes',
        'account_subscriptions',
        'backup_archives',
        'conversion_jobs',
        'material_files',
        'account_quotas',
        'account_plans',
        'user_profiles',
        'user_feature_access',
        'user_roles',
      ];
      for (const table of relatedTables) {
        const { error: cleanupError } = await admin
          .from(table)
          .delete()
          .eq('user_id', targetUserId);
        if (cleanupError && cleanupError.code !== '42P01') {
          return json({ error: `Не удалось очистить ${table}: ${cleanupError.message}` }, 400);
        }
      }

      const { error } = await admin.auth.admin.deleteUser(targetUserId, false);
      if (error) return json({ error: error.message }, 400);
      await writeAudit('user.deleted', null, 'critical', {
        deleted_user_id: targetUserId,
        target_email: targetEmail,
        deleted_by: actor.email,
      });
      return json({ success: true });
    }

    return json({ error: 'Unknown action' }, 400);
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
