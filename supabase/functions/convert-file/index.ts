import { createClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
};
const cloudConvertUrl = 'https://api.cloudconvert.com/v2';
const zamzarUrl = 'https://sandbox.zamzar.com/v1';
const zamzarFreeMaxBytes = 1_000_000;
const formatPattern = /^[a-z0-9]{1,12}$/;

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function providerError(responseStatus: number, payload: { message?: string; code?: string }) {
  const details = `${payload.code ?? ''} ${payload.message ?? ''}`.toLowerCase();
  if (
    responseStatus === 401 ||
    responseStatus === 403 ||
    details.includes('invalid key') ||
    details.includes('api key')
  ) {
    return 'Серверный ключ CloudConvert недействителен. Обратитесь к администратору.';
  }
  if (details.includes('credit') || details.includes('quota') || details.includes('balance')) {
    return 'Бесплатный лимит CloudConvert исчерпан. Попробуйте после его обновления.';
  }
  if (responseStatus === 429) {
    return 'CloudConvert получил слишком много запросов. Подождите минуту и попробуйте снова.';
  }
  if (responseStatus === 422) {
    return 'CloudConvert не поддерживает выбранное направление или не смог прочитать файл.';
  }
  return payload.message || 'Ошибка сервера конвертации.';
}

function isProviderQuotaError(payload: { message?: string; code?: string }) {
  const details = `${payload.code ?? ''} ${payload.message ?? ''}`.toLowerCase();
  return details.includes('credit') || details.includes('quota') || details.includes('balance');
}

function zamzarAuthorization(apiKey: string) {
  return `Basic ${btoa(`${apiKey}:`)}`;
}

function zamzarError(payload: { errors?: Array<{ message?: string; code?: number }> }) {
  const error = payload.errors?.[0];
  if (error?.code === 23 || error?.code === 24) {
    return 'Бесплатный лимит резервного конвертера также исчерпан.';
  }
  return error?.message || 'Резервный конвертер не смог обработать файл.';
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  const authorization = request.headers.get('Authorization');
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const apiKey = Deno.env.get('CLOUDCONVERT_API_KEY');
  const zamzarApiKey = Deno.env.get('ZAMZAR_API_KEY');
  if (!authorization || !supabaseUrl || !anonKey) return json({ error: 'Unauthorized' }, 401);
  if (!apiKey) return json({ error: 'CLOUDCONVERT_API_KEY is not configured' }, 503);

  const supabase = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authorization } },
  });
  const { data: userData, error: userError } = await supabase.auth.getUser();
  const user = userData.user;
  if (userError || !user) return json({ error: 'Unauthorized' }, 401);
  const { data: verifiedSession } = await supabase.rpc('current_session_is_verified');
  if (!verifiedSession) {
    return json({ error: 'Требуется подтверждение входа кодом из письма.' }, 403);
  }
  const { data: access, error: accessError } = await supabase
    .from('user_roles')
    .select('role,status')
    .eq('user_id', user.id)
    .single();
  if (accessError || access?.status !== 'active') {
    return json({ error: 'Аккаунт не имеет доступа к конвертации.' }, 403);
  }
  if (access.role !== 'superadmin') {
    const { data: featureAccess } = await supabase
      .from('user_feature_access')
      .select('enabled')
      .eq('user_id', user.id)
      .eq('feature_key', 'conversion')
      .eq('enabled', true)
      .maybeSingle();
    if (!featureAccess) {
      return json({ error: 'Конвертация не выдана для этого аккаунта.' }, 403);
    }
  }

  try {
    const body = await request.json();
    if (body.action === 'delete') {
      const { data: row } = await supabase
        .from('conversion_jobs')
        .select('id,provider_job_id,input_storage_path,output_storage_path')
        .eq('id', body.id)
        .single();
      if (!row) return json({ error: 'Job not found' }, 404);
      if (row.provider_job_id) {
        if (row.provider_job_id.startsWith('zamzar:') && zamzarApiKey) {
          await fetch(`${zamzarUrl}/jobs/${row.provider_job_id.slice(7)}`, {
            method: 'DELETE',
            headers: { Authorization: zamzarAuthorization(zamzarApiKey) },
          });
        } else {
          await fetch(`${cloudConvertUrl}/jobs/${row.provider_job_id}`, {
            method: 'DELETE',
            headers: { Authorization: `Bearer ${apiKey}` },
          });
        }
      }
      const paths = [row.input_storage_path, row.output_storage_path].filter(Boolean) as string[];
      if (paths.length) await supabase.storage.from('conversion-files').remove(paths);
      const { error: deleteError } = await supabase
        .from('conversion_jobs')
        .delete()
        .eq('id', row.id);
      if (deleteError) return json({ error: deleteError.message }, 400);
      return json({ id: row.id, deleted: true });
    }

    if (body.action === 'status') {
      const { data: row } = await supabase
        .from('conversion_jobs')
        .select('id,provider_job_id,status,input_storage_path,output_storage_path,output_format')
        .eq('id', body.id)
        .single();
      if (!row?.provider_job_id) return json({ error: 'Job not found' }, 404);

      if (row.status === 'finished' && row.output_storage_path) {
        const { data: signedOutput, error: signedOutputError } = await supabase.storage
          .from('conversion-files')
          .createSignedUrl(row.output_storage_path, 3600);
        if (signedOutputError) return json({ error: 'Result file is unavailable' }, 404);
        return json({ id: row.id, status: 'finished', outputUrl: signedOutput.signedUrl });
      }

      const isZamzar = row.provider_job_id.startsWith('zamzar:');
      let output: { url?: string; size?: number } | null = null;
      let zamzarFileIds: number[] = [];
      let status: 'processing' | 'finished' | 'error' = 'processing';
      let errorMessage: string | null = null;
      if (isZamzar) {
        if (!zamzarApiKey) return json({ error: 'Резервный конвертер не настроен.' }, 503);
        const jobId = row.provider_job_id.slice(7);
        const response = await fetch(`${zamzarUrl}/jobs/${jobId}`, {
          headers: { Authorization: zamzarAuthorization(zamzarApiKey) },
        });
        const payload = await response.json();
        if (!response.ok) return json({ error: zamzarError(payload) }, response.status);
        status =
          payload.status === 'successful'
            ? 'finished'
            : payload.status === 'failed' || payload.status === 'cancelled'
              ? 'error'
              : 'processing';
        errorMessage = status === 'error' ? payload.failure?.message || 'Ошибка конвертации' : null;
        const target = payload.target_files?.[0];
        if (status === 'finished' && target?.id) {
          zamzarFileIds = [payload.source_file?.id, target.id].filter((id): id is number =>
            Number.isInteger(id),
          );
          output = {
            url: `${zamzarUrl}/files/${target.id}/content`,
            size: Number(target.size) || undefined,
          };
        }
      } else {
        const response = await fetch(`${cloudConvertUrl}/jobs/${row.provider_job_id}`, {
          headers: { Authorization: `Bearer ${apiKey}` },
        });
        const payload = await response.json();
        if (!response.ok)
          return json({ error: providerError(response.status, payload) }, response.status);
        const job = payload.data;
        const exportTask = job.tasks?.find(
          (task: { operation: string }) => task.operation === 'export/url',
        );
        const convertTask = job.tasks?.find(
          (task: { operation: string }) => task.operation === 'convert',
        );
        output = exportTask?.result?.files?.[0] ?? null;
        status =
          job.status === 'finished' ? 'finished' : job.status === 'error' ? 'error' : 'processing';
        errorMessage = status === 'error' ? convertTask?.message || 'Ошибка конвертации' : null;
      }
      let outputStoragePath: string | null = null;
      let outputUrl: string | null = null;

      if (status === 'finished' && output?.url) {
        let resultResponse = await fetch(
          output.url,
          isZamzar && zamzarApiKey
            ? {
                headers: { Authorization: zamzarAuthorization(zamzarApiKey) },
                redirect: 'manual',
              }
            : undefined,
        );
        if (isZamzar && resultResponse.status >= 300 && resultResponse.status < 400) {
          const location = resultResponse.headers.get('location');
          if (location) resultResponse = await fetch(location);
        }
        if (!resultResponse.ok) return json({ error: 'Cannot download converted file' }, 502);
        const resultBlob = await resultResponse.blob();
        outputStoragePath = `${user.id}/${row.id}/result.${row.output_format}`;
        const { error: uploadError } = await supabase.storage
          .from('conversion-files')
          .upload(outputStoragePath, resultBlob, {
            contentType: resultBlob.type || 'application/octet-stream',
            upsert: true,
          });
        if (uploadError) {
          status = 'error';
          await supabase
            .from('conversion_jobs')
            .update({
              status: 'error',
              error_message: `Cannot save converted file: ${uploadError.message}`,
              updated_at: new Date().toISOString(),
            })
            .eq('id', row.id);
          return json({ error: `Cannot save converted file: ${uploadError.message}` }, 500);
        }
        const { data: signedOutput } = await supabase.storage
          .from('conversion-files')
          .createSignedUrl(outputStoragePath, 3600);
        outputUrl = signedOutput?.signedUrl ?? null;
        await supabase.storage.from('conversion-files').remove([row.input_storage_path]);
        if (isZamzar && zamzarApiKey) {
          await Promise.all(
            zamzarFileIds.map((fileId) =>
              fetch(`${zamzarUrl}/files/${fileId}`, {
                method: 'DELETE',
                headers: { Authorization: zamzarAuthorization(zamzarApiKey) },
              }),
            ),
          );
        }
      }
      await supabase
        .from('conversion_jobs')
        .update({
          status,
          output_url: null,
          output_storage_path: outputStoragePath,
          output_size: output?.size ?? null,
          error_message: errorMessage,
          updated_at: new Date().toISOString(),
        })
        .eq('id', row.id);
      return json({ id: row.id, status, outputUrl, error: errorMessage });
    }

    const { inputPath, inputName, inputFormat, outputFormat, inputSize } = body;
    if (
      !inputPath?.startsWith(`${user.id}/`) ||
      !inputName ||
      !formatPattern.test(inputFormat) ||
      !formatPattern.test(outputFormat) ||
      !Number.isSafeInteger(inputSize) ||
      inputSize < 0 ||
      inputSize > 52_428_800
    ) {
      return json({ error: 'Invalid conversion request' }, 400);
    }
    const { data: usage, error: usageError } = await supabase.rpc('get_my_account_usage');
    if (usageError || !usage) return json({ error: 'Не удалось проверить лимиты аккаунта.' }, 400);
    if (inputSize > Number(usage.maxFileSizeBytes)) {
      return json({ error: 'Файл превышает разрешённый размер аккаунта.' }, 413);
    }
    if (Number(usage.monthlyConversions) >= Number(usage.monthlyConversionLimit)) {
      return json({ error: 'Месячный лимит серверных конвертаций исчерпан.' }, 429);
    }
    const { data: signed, error: signedError } = await supabase.storage
      .from('conversion-files')
      .createSignedUrl(inputPath, 3600);
    if (signedError || !signed?.signedUrl) return json({ error: 'Input file is unavailable' }, 400);

    const { data: created, error: createError } = await supabase
      .from('conversion_jobs')
      .insert({
        user_id: user.id,
        input_name: inputName,
        input_format: inputFormat,
        output_format: outputFormat,
        input_size: inputSize,
        input_storage_path: inputPath,
        status: 'queued',
      })
      .select('id')
      .single();
    if (createError || !created)
      return json({ error: createError?.message || 'Cannot create job' }, 400);

    const response = await fetch(`${cloudConvertUrl}/jobs`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        tag: created.id,
        tasks: {
          'import-file': { operation: 'import/url', url: signed.signedUrl, filename: inputName },
          'convert-file': {
            operation: 'convert',
            input: 'import-file',
            input_format: inputFormat,
            output_format: outputFormat,
          },
          'export-file': { operation: 'export/url', input: 'convert-file' },
        },
      }),
    });
    const payload = await response.json();
    if (!response.ok) {
      if (isProviderQuotaError(payload) && zamzarApiKey && inputSize <= zamzarFreeMaxBytes) {
        const zamzarBody = new URLSearchParams({
          source_file: signed.signedUrl,
          source_format: inputFormat,
          target_format: outputFormat,
        });
        const fallbackResponse = await fetch(`${zamzarUrl}/jobs`, {
          method: 'POST',
          headers: {
            Authorization: zamzarAuthorization(zamzarApiKey),
            'Content-Type': 'application/x-www-form-urlencoded',
          },
          body: zamzarBody,
        });
        const fallbackPayload = await fallbackResponse.json();
        if (fallbackResponse.ok && fallbackPayload.id) {
          await supabase
            .from('conversion_jobs')
            .update({
              provider_job_id: `zamzar:${fallbackPayload.id}`,
              status: 'processing',
              error_message: null,
              updated_at: new Date().toISOString(),
            })
            .eq('id', created.id);
          return json({ id: created.id, status: 'processing', provider: 'zamzar' });
        }
        const fallbackMessage = zamzarError(fallbackPayload);
        await supabase
          .from('conversion_jobs')
          .update({
            status: 'error',
            error_message: fallbackMessage,
            updated_at: new Date().toISOString(),
          })
          .eq('id', created.id);
        return json({ error: fallbackMessage }, fallbackResponse.status);
      }
      const message = providerError(response.status, payload);
      const fallbackHint =
        isProviderQuotaError(payload) && zamzarApiKey && inputSize > zamzarFreeMaxBytes
          ? ' Резервный бесплатный сервис принимает файлы только до 1 МБ.'
          : '';
      await supabase
        .from('conversion_jobs')
        .update({
          status: 'error',
          error_message: `${message}${fallbackHint}`,
          updated_at: new Date().toISOString(),
        })
        .eq('id', created.id);
      return json({ error: `${message}${fallbackHint}` }, response.status);
    }
    await supabase
      .from('conversion_jobs')
      .update({
        provider_job_id: payload.data.id,
        status: 'processing',
        updated_at: new Date().toISOString(),
      })
      .eq('id', created.id);
    return json({ id: created.id, status: 'processing', provider: 'cloudconvert' });
  } catch (error) {
    return json({ error: error instanceof Error ? error.message : 'Unexpected error' }, 500);
  }
});
