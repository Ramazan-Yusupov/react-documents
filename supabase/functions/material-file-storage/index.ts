import { AwsClient } from 'npm:aws4fetch@1.0.20';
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

function safeFileName(name: string) {
  return (
    name
      .trim()
      .replace(/[\\/\0]/g, '_')
      .slice(0, 180) || 'file'
  );
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  const rawEndpoint = Deno.env.get('STORAGE_S3_ENDPOINT');
  const region = Deno.env.get('STORAGE_S3_REGION');
  const accessKeyId = Deno.env.get('STORAGE_S3_ACCESS_KEY_ID');
  const secretAccessKey = Deno.env.get('STORAGE_S3_SECRET_ACCESS_KEY');
  const bucket = Deno.env.get('STORAGE_S3_BUCKET');

  if (!authorization || !supabaseUrl || !anonKey || !serviceKey)
    return json({ error: 'Unauthorized' }, 401);
  if (!rawEndpoint || !region || !accessKeyId || !secretAccessKey || !bucket)
    return json({ error: 'S3 storage is not configured', code: 'S3_NOT_CONFIGURED' }, 503);

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const admin = createClient(supabaseUrl, serviceKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const { data: authData, error: authError } = await userClient.auth.getUser();
  const user = authData.user;
  if (authError || !user) return json({ error: 'Unauthorized' }, 401);
  const [{ data: verifiedSession }, { data: access, error: accessError }] = await Promise.all([
    userClient.rpc('current_session_is_verified'),
    admin.from('user_roles').select('status').eq('user_id', user.id).single(),
  ]);
  if (!verifiedSession)
    return json({ error: 'Требуется подтверждение входа кодом из письма.' }, 403);
  if (accessError || access?.status !== 'active')
    return json({ error: 'Аккаунт заблокирован или недоступен.' }, 403);

  let body: Record<string, unknown>;
  try {
    body = await request.json();
  } catch {
    return json({ error: 'Invalid JSON body' }, 400);
  }

  const action = String(body.action ?? '');
  const fileId = String(body.fileId ?? '');
  if (!/^[a-zA-Z0-9_-]{8,100}$/.test(fileId)) return json({ error: 'Invalid file ID' }, 400);

  const aws = new AwsClient({ accessKeyId, secretAccessKey, service: 's3', region });
  const endpoint = rawEndpoint.replace(/\/$/, '').startsWith('http')
    ? rawEndpoint.replace(/\/$/, '')
    : `https://${rawEndpoint.replace(/\/$/, '')}`;

  if (action === 'create-upload-url') {
    const fileName = safeFileName(String(body.fileName ?? 'file'));
    const sizeBytes = Number(body.sizeBytes);
    if (!Number.isSafeInteger(sizeBytes) || sizeBytes < 1)
      return json({ error: 'Invalid file size' }, 400);

    const { data: quota } = await admin
      .from('account_quotas')
      .select('material_storage_limit_bytes,max_file_size_bytes')
      .eq('user_id', user.id)
      .maybeSingle();
    const storageLimit = Number(quota?.material_storage_limit_bytes ?? 104_857_600);
    const fileLimit = Number(quota?.max_file_size_bytes ?? 52_428_800);
    if (sizeBytes > fileLimit) return json({ error: 'Файл превышает лимит аккаунта.' }, 413);

    const [{ data: materialRows }, { data: backupRows }] = await Promise.all([
      admin.from('material_files').select('size_bytes').eq('user_id', user.id),
      admin.from('backup_archives').select('size_bytes').eq('user_id', user.id),
    ]);
    const usedBytes = [...(materialRows ?? []), ...(backupRows ?? [])].reduce(
      (sum, row) => sum + Number(row.size_bytes || 0),
      0,
    );
    if (usedBytes + sizeBytes > storageLimit)
      return json({ error: 'Недостаточно свободного места в аккаунте.' }, 413);

    const storagePath = `${user.id}/${fileId}/${fileName}`;
    const signed = new URL(
      `${endpoint}/${bucket}/${storagePath.split('/').map(encodeURIComponent).join('/')}`,
    );
    signed.searchParams.set('X-Amz-Expires', '900');
    const signedRequest = await aws.sign(signed, { method: 'PUT', aws: { signQuery: true } });
    return json({ provider: 's3_primary', storagePath, signedUrl: signedRequest.url });
  }

  if (action === 'abort-upload') {
    const storagePath = String(body.storagePath ?? '');
    if (!storagePath.startsWith(`${user.id}/${fileId}/`))
      return json({ error: 'Invalid storage path' }, 400);
    const objectUrl = new URL(
      `${endpoint}/${bucket}/${storagePath.split('/').map(encodeURIComponent).join('/')}`,
    );
    const response = await aws.fetch(objectUrl, { method: 'DELETE' });
    if (!response.ok && response.status !== 404)
      return json({ error: `S3 delete failed (${response.status})` }, 502);
    return json({ deleted: true });
  }

  const { data: file, error: fileError } = await admin
    .from('material_files')
    .select('storage_path,storage_provider,original_name')
    .eq('id', fileId)
    .eq('user_id', user.id)
    .maybeSingle();
  if (fileError || !file) return json({ error: 'File not found' }, 404);
  if (file.storage_provider !== 's3_primary')
    return json({ error: 'File is not stored in the primary S3 storage' }, 409);

  const objectUrl = new URL(
    `${endpoint}/${bucket}/${String(file.storage_path).split('/').map(encodeURIComponent).join('/')}`,
  );
  if (action === 'create-download-url') {
    objectUrl.searchParams.set('X-Amz-Expires', '300');
    const signedRequest = await aws.sign(objectUrl, { method: 'GET', aws: { signQuery: true } });
    return json({ signedUrl: signedRequest.url, fileName: file.original_name });
  }
  if (action === 'delete') {
    const response = await aws.fetch(objectUrl, { method: 'DELETE' });
    if (!response.ok && response.status !== 404)
      return json({ error: `S3 delete failed (${response.status})` }, 502);
    return json({ deleted: true });
  }
  return json({ error: 'Unknown action' }, 400);
});
