import { supabase } from '@/shared/config/supabase';

type UploadTicket = {
  provider: 's3_primary';
  storagePath: string;
  signedUrl: string;
};

async function invoke<T>(body: Record<string, unknown>): Promise<T | null> {
  if (!supabase) return null;
  const { data, error } = await supabase.functions.invoke('material-file-storage', { body });
  if (error) {
    // External S3 storage is optional during rollout. If the function or its
    // secrets are absent, the existing Supabase Storage remains the fallback.
    if (error.context?.status === 404 || error.context?.status === 503) return null;
    throw new Error(error.message);
  }
  return data as T;
}

export async function uploadMaterialFileToPrimaryS3(
  fileId: string,
  fileName: string,
  source: Blob,
): Promise<{ storagePath: string } | null> {
  const ticket = await invoke<UploadTicket>({
    action: 'create-upload-url',
    fileId,
    fileName,
    sizeBytes: source.size,
  });
  if (!ticket) return null;
  const response = await fetch(ticket.signedUrl, { method: 'PUT', body: source });
  if (!response.ok)
    throw new Error(`Не удалось загрузить файл в основное хранилище (${response.status}).`);
  return { storagePath: ticket.storagePath };
}

export async function downloadMaterialFileFromPrimaryS3(fileId: string): Promise<Blob | null> {
  const ticket = await invoke<{ signedUrl: string }>({ action: 'create-download-url', fileId });
  if (!ticket) return null;
  const response = await fetch(ticket.signedUrl);
  if (!response.ok) return null;
  return response.blob();
}

export async function deleteMaterialFileFromPrimaryS3(fileId: string): Promise<void> {
  await invoke({ action: 'delete', fileId });
}

export async function abortMaterialFilePrimaryS3Upload(
  fileId: string,
  storagePath: string,
): Promise<void> {
  await invoke({ action: 'abort-upload', fileId, storagePath });
}
