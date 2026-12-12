import { usePlanStore, type MaterialFile, type UserPlanData } from '@/entities/plan';
import { supabase } from '@/shared/config/supabase';

import {
  readLocalMaterialFile,
  readLocalFileSearchIndex,
  saveMaterialBlob,
  type CloudMaterialFileContext,
} from './storage';
import {
  abortMaterialFilePrimaryS3Upload,
  deleteMaterialFileFromPrimaryS3,
  downloadMaterialFileFromPrimaryS3,
  uploadMaterialFileToPrimaryS3,
} from './s3Storage';

const BUCKET = 'material-files';
const MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

type FileContext = {
  day: number;
  materialId: string;
  file: MaterialFile;
};

export async function syncMaterialFiles(day: number, materialId: string, files: MaterialFile[]) {
  const userId = await getCurrentUserId();
  if (!userId || !files.length) return;
  await uploadFiles(
    userId,
    files.map((file) => ({ day, materialId, file })),
  );
}

export async function syncPlanMaterialFiles(userId: string, plan: UserPlanData) {
  const contexts = new Map<string, FileContext>();
  const days = [...plan.template.days, ...Object.values(plan.dayOverrides)];

  for (const day of days) {
    for (const material of day.tasks) {
      for (const file of material.files ?? []) {
        if (!contexts.has(file.id))
          contexts.set(file.id, { day: day.day, materialId: material.id, file });
      }
    }
  }

  if (contexts.size) await uploadFiles(userId, [...contexts.values()]);
}

/**
 * Восстанавливает потерянный Blob, не меняя ID файла в плане и ссылки на него.
 * Работает для любого расширения: формат влияет только на последующий просмотр.
 */
export async function recoverMaterialFile(
  day: number,
  materialId: string,
  metadata: MaterialFile,
  source: File,
) {
  if (source.size > MAX_FILE_SIZE_BYTES) {
    throw new Error('Файл превышает максимальный размер 50 МБ.');
  }
  const expectedExtension = fileExtension(metadata.name);
  const sourceExtension = fileExtension(source.name);
  if (expectedExtension !== sourceExtension) {
    throw new Error(`Выберите файл формата .${expectedExtension || 'без расширения'}.`);
  }
  const checksum = await calculateChecksum(source);
  if (metadata.checksum && checksum && metadata.checksum !== checksum) {
    throw new Error('Содержимое выбранного файла не совпадает с сохранённым оригиналом.');
  }

  await saveMaterialBlob(metadata.id, source);
  const userId = await getCurrentUserId();
  if (!userId || !supabase) return { cloud: false, warning: null };

  let storagePath = `${userId}/${metadata.id}/${safeFileName(metadata.name)}`;
  const mimeType = source.type || metadata.type || 'application/octet-stream';
  let storageProvider: 'supabase' | 's3_primary' = 'supabase';
  try {
    const s3Upload = await uploadMaterialFileToPrimaryS3(metadata.id, metadata.name, source);
    if (s3Upload) {
      storagePath = s3Upload.storagePath;
      storageProvider = 's3_primary';
    } else {
      const { error } = await supabase.storage.from(BUCKET).upload(storagePath, source, {
        contentType: mimeType,
        upsert: true,
      });
      if (error) throw error;
    }
  } catch (error) {
    return {
      cloud: false,
      warning: `Локальная копия сохранена, но облако недоступно: ${error instanceof Error ? error.message : 'ошибка загрузки'}`,
    };
  }

  const { error: metadataError } = await supabase.from('material_files').upsert({
    id: metadata.id,
    user_id: userId,
    material_id: materialId,
    day_number: day,
    original_name: metadata.name,
    mime_type: mimeType,
    size_bytes: source.size,
    checksum_sha256: checksum ?? metadata.checksum ?? null,
    storage_path: storagePath,
    storage_provider: storageProvider,
    conversion_status: 'pending',
    metadata: {
      localCreatedAt: metadata.createdAt,
      recoveredAt: new Date().toISOString(),
    },
  });
  if (metadataError) {
    if (storageProvider === 's3_primary') {
      await abortMaterialFilePrimaryS3Upload(metadata.id, storagePath).catch(() => undefined);
    } else {
      await supabase.storage.from(BUCKET).remove([storagePath]);
    }
    return {
      cloud: false,
      warning: `Файл загружен, но метаданные не восстановлены: ${metadataError.message}`,
    };
  }
  return { cloud: true, warning: null };
}

export async function downloadCloudMaterialFile(
  id: string,
  context?: CloudMaterialFileContext,
): Promise<Blob | null> {
  if (!supabase) return null;

  const { data: exactRow, error: rowError } = await supabase
    .from('material_files')
    .select('storage_path,storage_provider,mime_type')
    .eq('id', id)
    .maybeSingle();

  if (rowError) return null;

  const candidates: Array<{
    storage_path: string;
    storage_provider: 'supabase' | 's3_primary';
    mime_type: string;
  }> = exactRow ? [exactRow] : [];
  // Старые планы могли сохранить новый ID метаданных после синхронизации,
  // хотя сам объект остался в облаке под прежним ID. Восстанавливаем такой
  // файл только по достаточно строгому набору признаков внутри аккаунта.
  if (context) {
    const { data: legacyRows, error: legacyError } = await supabase
      .from('material_files')
      .select('storage_path,storage_provider,mime_type')
      .eq('material_id', context.materialId)
      .eq('day_number', context.day)
      .eq('original_name', context.fileName)
      .order('created_at', { ascending: false })
      .limit(5);
    if (!legacyError) {
      for (const legacyRow of legacyRows ?? []) {
        if (!candidates.some((candidate) => candidate.storage_path === legacyRow.storage_path)) {
          candidates.push(legacyRow);
        }
      }
    }
  }

  for (const candidate of candidates) {
    if (candidate.storage_provider === 's3_primary') {
      const data = await downloadMaterialFileFromPrimaryS3(id);
      if (!data) continue;
      const mimeType = candidate.mime_type || context?.mimeType;
      const blob = mimeType && data.type !== mimeType ? new Blob([data], { type: mimeType }) : data;
      await saveMaterialBlob(id, blob);
      return blob;
    }
    const { data, error } = await supabase.storage.from(BUCKET).download(candidate.storage_path);
    if (error || !data) continue;
    const mimeType = candidate.mime_type || context?.mimeType;
    const blob = mimeType && data.type !== mimeType ? new Blob([data], { type: mimeType }) : data;
    await saveMaterialBlob(id, blob);
    return blob;
  }
  return null;
}

export async function deleteMaterialFiles(fileIds: string[]) {
  const state = usePlanStore.getState();
  const referencedIds = new Set(
    state.template.days.flatMap((templateDay) => {
      const day = state.dayOverrides[String(templateDay.day)] ?? templateDay;
      return day.tasks.flatMap((task) => (task.files ?? []).map((file) => file.id));
    }),
  );
  const uniqueIds = [...new Set(fileIds)].filter((id) => !referencedIds.has(id));
  if (!uniqueIds.length) return;

  if (supabase) {
    const rows: Array<{
      id: string;
      storage_path: string;
      storage_provider: 'supabase' | 's3_primary';
      preview_storage_path: string | null;
    }> = [];
    for (let index = 0; index < uniqueIds.length; index += 100) {
      const { data, error } = await supabase
        .from('material_files')
        .select('id,storage_path,storage_provider,preview_storage_path')
        .in('id', uniqueIds.slice(index, index + 100));
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
    }

    const paths = rows
      .filter((row) => row.storage_provider === 'supabase')
      .flatMap((row) =>
        [row.storage_path, row.preview_storage_path].filter((path): path is string =>
          Boolean(path),
        ),
      );

    await Promise.all(
      rows
        .filter((row) => row.storage_provider === 's3_primary')
        .map((row) => deleteMaterialFileFromPrimaryS3(row.id)),
    );

    for (let index = 0; index < paths.length; index += 100) {
      const { error } = await supabase.storage.from(BUCKET).remove(paths.slice(index, index + 100));
      if (error) throw new Error(error.message);
    }

    for (let index = 0; index < uniqueIds.length; index += 100) {
      const { error } = await supabase
        .from('material_files')
        .delete()
        .in('id', uniqueIds.slice(index, index + 100));
      if (error) throw new Error(error.message);
    }
  }

  const { deleteLocalMaterialFile } = await import('./storage');
  await Promise.all(uniqueIds.map(deleteLocalMaterialFile));
}

async function uploadFiles(userId: string, contexts: FileContext[]) {
  if (!supabase || !contexts.length) return;

  const ids = contexts.map(({ file }) => file.id);
  const uploaded = new Set<string>();
  for (let index = 0; index < ids.length; index += 100) {
    const { data: existing, error: existingError } = await supabase
      .from('material_files')
      .select('id')
      .in('id', ids.slice(index, index + 100));

    if (existingError) throw new Error(existingError.message);
    for (const row of existing ?? []) uploaded.add(row.id);
  }

  for (const { day, materialId, file } of contexts) {
    if (uploaded.has(file.id)) continue;
    const blob = await readLocalMaterialFile(file.id);
    if (!blob) continue;
    const searchIndex = await readLocalFileSearchIndex(file.id);

    let storagePath = `${userId}/${file.id}/${safeFileName(file.name)}`;
    let storageProvider: 'supabase' | 's3_primary' = 'supabase';
    const s3Upload = await uploadMaterialFileToPrimaryS3(file.id, file.name, blob);
    if (s3Upload) {
      storagePath = s3Upload.storagePath;
      storageProvider = 's3_primary';
    } else {
      const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, blob, {
        contentType: file.type || 'application/octet-stream',
        upsert: true,
      });
      if (uploadError) throw new Error(uploadError.message);
    }

    const { error: metadataError } = await supabase.from('material_files').upsert({
      id: file.id,
      user_id: userId,
      material_id: materialId,
      day_number: day,
      original_name: file.name,
      mime_type: file.type || 'application/octet-stream',
      size_bytes: file.size,
      checksum_sha256: file.checksum ?? null,
      storage_path: storagePath,
      storage_provider: storageProvider,
      extracted_text: searchIndex?.text ?? null,
      conversion_status:
        searchIndex?.method === 'unsupported' ? 'unsupported' : searchIndex ? 'ready' : 'pending',
      metadata: {
        localCreatedAt: file.createdAt,
        extractionMethod: searchIndex?.method ?? null,
        extractedPageCount: searchIndex?.pageCount ?? null,
        textIndexedAt: searchIndex?.indexedAt ?? null,
      },
    });
    if (metadataError) {
      if (storageProvider === 's3_primary')
        await abortMaterialFilePrimaryS3Upload(file.id, storagePath);
      else await supabase.storage.from(BUCKET).remove([storagePath]);
      throw new Error(metadataError.message);
    }
  }
}

async function getCurrentUserId() {
  if (!supabase) return null;
  const { data } = await supabase.auth.getUser();
  return data.user?.id ?? null;
}

function safeFileName(name: string) {
  return name.trim().replace(/[\\/\0]/g, '_') || 'file';
}

function fileExtension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLocaleLowerCase('en-US') : '';
}

async function calculateChecksum(blob: Blob): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}
