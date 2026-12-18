import { supabase } from '@/shared/config/supabase';

import type { BackupSummary } from './archive';

const BUCKET = 'backup-archives';

export interface CloudBackup {
  id: string;
  storagePath: string;
  fileName: string;
  sizeBytes: number;
  filesCount: number;
  materialsCount: number;
  createdAt: string;
}

interface CloudBackupRow {
  id: string;
  storage_path: string;
  file_name: string;
  size_bytes: number;
  files_count: number;
  materials_count: number;
  created_at: string;
}

function fromRow(row: CloudBackupRow): CloudBackup {
  return {
    id: row.id,
    storagePath: row.storage_path,
    fileName: row.file_name,
    sizeBytes: Number(row.size_bytes),
    filesCount: row.files_count,
    materialsCount: row.materials_count,
    createdAt: row.created_at,
  };
}

function requireSupabase() {
  if (!supabase) throw new Error('Supabase не подключён.');
  return supabase;
}

export async function listCloudBackups() {
  const client = requireSupabase();
  const { data, error } = await client
    .from('backup_archives')
    .select('id,storage_path,file_name,size_bytes,files_count,materials_count,created_at')
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data as CloudBackupRow[]).map(fromRow);
}

export async function uploadCloudBackup(
  userId: string,
  blob: Blob,
  summary: BackupSummary,
  preferredFileName?: string,
) {
  const client = requireSupabase();
  const timestamp = new Date().toISOString().replaceAll(':', '-');
  const fileName = preferredFileName?.trim() || `documents-backup-${timestamp}.zip`;
  const storagePath = `${userId}/${crypto.randomUUID()}.zip`;
  const { error: uploadError } = await client.storage.from(BUCKET).upload(storagePath, blob, {
    contentType: 'application/zip',
    upsert: false,
  });
  if (uploadError) throw uploadError;

  const { data, error } = await client
    .from('backup_archives')
    .insert({
      user_id: userId,
      storage_path: storagePath,
      file_name: fileName,
      size_bytes: blob.size,
      files_count: summary.files,
      materials_count: summary.materials,
    })
    .select('id,storage_path,file_name,size_bytes,files_count,materials_count,created_at')
    .single();
  if (error) {
    await client.storage.from(BUCKET).remove([storagePath]);
    throw error;
  }
  return fromRow(data as CloudBackupRow);
}

export async function downloadCloudBackup(backup: CloudBackup) {
  const client = requireSupabase();
  const { data, error } = await client.storage.from(BUCKET).download(backup.storagePath);
  if (error) throw error;
  return new File([data], backup.fileName, { type: 'application/zip' });
}

export async function deleteCloudBackup(backup: CloudBackup) {
  const client = requireSupabase();
  const { error: storageError } = await client.storage.from(BUCKET).remove([backup.storagePath]);
  if (storageError) throw storageError;
  const { error } = await client.from('backup_archives').delete().eq('id', backup.id);
  if (error) throw error;
}
