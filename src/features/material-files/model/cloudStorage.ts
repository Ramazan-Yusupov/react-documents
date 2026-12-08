import { usePlanStore, type MaterialFile, type UserPlanData } from '@/entities/plan';
import { supabase } from '@/shared/config/supabase';

import {
  readLocalMaterialFile,
  saveMaterialBlob,
  type CloudMaterialFileContext,
} from './storage';

const BUCKET = 'material-files';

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

export async function downloadCloudMaterialFile(
  id: string,
  context?: CloudMaterialFileContext,
): Promise<Blob | null> {
  if (!supabase) return null;

  const { data: exactRow, error: rowError } = await supabase
    .from('material_files')
    .select('storage_path,mime_type')
    .eq('id', id)
    .maybeSingle();

  if (rowError) return null;

  const candidates: Array<{ storage_path: string; mime_type: string }> = exactRow ? [exactRow] : [];
  // Старые планы могли сохранить новый ID метаданных после синхронизации,
  // хотя сам объект остался в облаке под прежним ID. Восстанавливаем такой
  // файл только по достаточно строгому набору признаков внутри аккаунта.
  if (context) {
    const { data: legacyRows, error: legacyError } = await supabase
      .from('material_files')
      .select('storage_path,mime_type')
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
    const rows: Array<{ id: string; storage_path: string; preview_storage_path: string | null }> =
      [];
    for (let index = 0; index < uniqueIds.length; index += 100) {
      const { data, error } = await supabase
        .from('material_files')
        .select('id,storage_path,preview_storage_path')
        .in('id', uniqueIds.slice(index, index + 100));
      if (error) throw new Error(error.message);
      rows.push(...(data ?? []));
    }

    const paths = rows.flatMap((row) =>
      [row.storage_path, row.preview_storage_path].filter((path): path is string => Boolean(path)),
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

    const storagePath = `${userId}/${file.id}/${safeFileName(file.name)}`;
    const { error: uploadError } = await supabase.storage.from(BUCKET).upload(storagePath, blob, {
      contentType: file.type || 'application/octet-stream',
      upsert: true,
    });
    if (uploadError) throw new Error(uploadError.message);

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
      conversion_status: 'pending',
      metadata: { localCreatedAt: file.createdAt },
    });
    if (metadataError) {
      await supabase.storage.from(BUCKET).remove([storagePath]);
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
