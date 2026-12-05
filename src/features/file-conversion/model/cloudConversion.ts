import { supabase } from '@/shared/config/supabase';
import type { ConversionHistoryItem } from './conversion';
import { getFileExtension } from './conversion';

const bucket = 'conversion-files';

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
  const { data, error } = await supabase.functions.invoke('convert-file', {
    body: {
      inputPath: path,
      inputName: file.name,
      inputFormat,
      outputFormat,
      inputSize: file.size,
    },
  });
  if (error || data?.error) {
    await supabase.storage.from(bucket).remove([path]);
    throw new Error(data?.error || error?.message || 'Не удалось создать задание.');
  }
  return data as { id: string; status: 'processing' };
}

export async function waitForCloudConversion(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  for (let attempt = 0; attempt < 60; attempt += 1) {
    const { data, error } = await supabase.functions.invoke('convert-file', {
      body: { action: 'status', id },
    });
    if (error || data?.error)
      throw new Error(data?.error || error?.message || 'Ошибка проверки задания.');
    if (data.status === 'finished' || data.status === 'error') {
      return data as { status: 'finished' | 'error'; outputUrl?: string; error?: string };
    }
    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }
  throw new Error('Конвертация продолжается. Её статус сохранён в истории.');
}

export async function getCloudConversionDownloadUrl(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  const { data, error } = await supabase.functions.invoke('convert-file', {
    body: { action: 'status', id },
  });
  if (error || data?.error) throw new Error(data?.error || error?.message || 'Файл недоступен.');
  if (data.status !== 'finished' || !data.outputUrl) throw new Error('Файл ещё обрабатывается.');
  return data.outputUrl as string;
}

export async function deleteCloudConversion(id: string) {
  if (!supabase) throw new Error('Supabase не подключён.');
  const { data, error } = await supabase.functions.invoke('convert-file', {
    body: { action: 'delete', id },
  });
  if (error || data?.error) {
    throw new Error(data?.error || error?.message || 'Не удалось удалить конвертацию.');
  }
}

export async function loadCloudConversionHistory(): Promise<ConversionHistoryItem[]> {
  if (!supabase) return [];
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return [];
  const { data, error } = await supabase
    .from('conversion_jobs')
    .select(
      'id,input_name,input_format,output_format,input_size,output_size,status,error_message,output_url,created_at',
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
