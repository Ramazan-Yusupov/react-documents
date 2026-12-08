import { supabase } from '@/shared/config/supabase';
import type { ConversionHistoryItem } from './conversion';
import { getFileExtension } from './conversion';

const bucket = 'conversion-files';

type FunctionErrorPayload = { error?: string; code?: string };

async function invokeConversionFunction(body: Record<string, unknown>) {
  if (!supabase) throw new Error('Supabase не подключён.');
  const { data, error } = await supabase.functions.invoke('convert-file', { body });
  if (!error && !data?.error) return data;

  let payload = data as FunctionErrorPayload | null;
  const context = (error as { context?: unknown } | null)?.context;
  if (!payload?.error && context instanceof Response) {
    try {
      payload = (await context.clone().json()) as FunctionErrorPayload;
    } catch {
      try {
        const message = await context.clone().text();
        if (message) payload = { error: message };
      } catch {
        // Ни JSON, ни текст недоступны — ниже используем безопасное сообщение.
      }
    }
  }
  throw new Error(payload?.error || error?.message || 'Ошибка серверной конвертации.');
}

function safeName(name: string) {
  return name.replace(/[^\p{L}\p{N}._-]+/gu, '_').slice(-180);
}

export async function startCloudConversion(file: File, outputFormat: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) throw new Error('Войдите в аккаунт для серверной конвертации.');
  const inputFormat = getFileExtension(file.name);
  const path = `${auth.user.id}/${crypto.randomUUID()}/${safeName(file.name)}`;
  const { error: uploadError } = await supabase.storage.from(bucket).upload(path, file, {
    contentType: file.type || 'application/octet-stream',
    upsert: false,
  });
  if (uploadError) throw new Error(uploadError.message);
  try {
    const data = await invokeConversionFunction({
      inputPath: path,
      inputName: file.name,
      inputFormat,
      outputFormat,
      inputSize: file.size,
    });
    return data as {
      id: string;
      status: 'processing';
      provider?: 'cloudconvert' | 'zamzar';
    };
  } catch (error) {
    await supabase.storage.from(bucket).remove([path]);
    throw error;
  }
}

export async function waitForCloudConversion(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const data = await invokeConversionFunction({ action: 'status', id });
    if (data.status === 'finished' || data.status === 'error') {
      return data as { status: 'finished' | 'error'; outputUrl?: string; error?: string };
    }
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
  throw new Error('Конвертация продолжается. Её статус сохранён в истории.');
}

export async function getCloudConversionDownloadUrl(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  const data = await invokeConversionFunction({ action: 'status', id });
  if (data.status !== 'finished' || !data.outputUrl) throw new Error('Файл ещё обрабатывается.');
  return data.outputUrl as string;
}

export async function deleteCloudConversion(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  await invokeConversionFunction({ action: 'delete', id });
}

export async function loadCloudConversionHistory(): Promise<ConversionHistoryItem[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await supabase
    .from('conversion_jobs')
    .select(
      'id,provider_job_id,input_name,input_format,output_format,input_size,output_size,status,error_message,output_url,created_at',
    )
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) return [];
  return (data ?? []).map((row) => ({
    id: `cloud-${row.id}`,
    cloudId: row.id,
    inputName: row.input_name,
    inputFormat: row.input_format,
    outputFormat: row.output_format,
    inputSize: Number(row.input_size),
    outputSize: row.output_size ? Number(row.output_size) : undefined,
    status: row.status === 'finished' ? 'success' : row.status === 'error' ? 'error' : 'processing',
    message: row.error_message ?? undefined,
    outputUrl: row.output_url ?? undefined,
    provider: row.provider_job_id?.startsWith('zamzar:') ? 'zamzar' : 'cloudconvert',
    createdAt: row.created_at,
  }));
}

export async function clearCloudConversionHistory() {
  if (!supabase) return;
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return;
  const { data: rows } = await supabase
    .from('conversion_jobs')
    .select('input_storage_path,output_storage_path')
    .eq('user_id', auth.user.id);
  const paths = (rows ?? []).flatMap((row) =>
    [row.input_storage_path, row.output_storage_path].filter((path): path is string =>
      Boolean(path),
    ),
  );
  for (let index = 0; index < paths.length; index += 100) {
    await supabase.storage.from(bucket).remove(paths.slice(index, index + 100));
  }
  await supabase.from('conversion_jobs').delete().eq('user_id', auth.user.id);
}
