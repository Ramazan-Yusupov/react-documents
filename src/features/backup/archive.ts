import {
  BlobReader,
  BlobWriter,
  TextReader,
  TextWriter,
  ZipReader,
  ZipWriter,
} from '@zip.js/zip.js';

import type { MaterialFile, PlanDay } from '@/entities/plan';
import { readMaterialFile, saveMaterialBlob } from '@/features/material-files';

import { restore, snapshot, validateBackup } from './model';

const MANIFEST_PATH = 'manifest.json';

interface ArchiveFile {
  id: string;
  name: string;
  type: string;
  size: number;
  checksum: string;
  path: string;
}

interface ArchiveManifest {
  format: 'documents-backup';
  version: 1;
  exportedAt: string;
  backup: ReturnType<typeof snapshot>;
  files: ArchiveFile[];
}

export interface BackupSummary {
  days: number;
  cards: number;
  materials: number;
  notes: number;
  files: number;
  fileBytes: number;
}

export interface InspectedBackup {
  source: File;
  manifest: ArchiveManifest;
  summary: BackupSummary;
}

function allStoredDays(backup: ReturnType<typeof snapshot>) {
  return [...backup.plan.template.days, ...Object.values(backup.plan.dayOverrides)];
}

function effectiveDays(backup: ReturnType<typeof snapshot>) {
  return backup.plan.template.days.map((day) => backup.plan.dayOverrides[String(day.day)] ?? day);
}

function collectFiles(days: PlanDay[]) {
  const files = new Map<string, MaterialFile>();
  for (const day of days) {
    for (const material of day.tasks) {
      for (const file of material.files ?? []) files.set(file.id, file);
    }
  }
  return [...files.values()];
}

function summarize(backup: ReturnType<typeof snapshot>, files: ArchiveFile[]): BackupSummary {
  const days = effectiveDays(backup);
  return {
    days: days.length,
    cards: days.reduce((total, day) => total + day.groups.length, 0),
    materials: days.reduce((total, day) => total + day.tasks.length, 0),
    notes: days.reduce((total, day) => total + day.widgets.length, 0),
    files: files.length,
    fileBytes: files.reduce((total, file) => total + file.size, 0),
  };
}

async function checksum(blob: Blob) {
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return [...new Uint8Array(digest)].map((value) => value.toString(16).padStart(2, '0')).join('');
}

function isManifest(value: unknown): value is ArchiveManifest {
  if (!value || typeof value !== 'object') return false;
  const manifest = value as Partial<ArchiveManifest>;
  return (
    manifest.format === 'documents-backup' &&
    manifest.version === 1 &&
    validateBackup(manifest.backup) &&
    Array.isArray(manifest.files) &&
    manifest.files.every(
      (file) =>
        Boolean(file) &&
        typeof file.id === 'string' &&
        typeof file.name === 'string' &&
        typeof file.type === 'string' &&
        Number.isSafeInteger(file.size) &&
        file.size >= 0 &&
        /^[a-f0-9]{64}$/.test(file.checksum) &&
        typeof file.path === 'string' &&
        file.path.startsWith('files/'),
    )
  );
}

export async function createFullBackup(onProgress?: (completed: number, total: number) => void) {
  const backup = snapshot();
  const sourceFiles = collectFiles(allStoredDays(backup));
  const writer = new ZipWriter(new BlobWriter('application/zip'));
  const files: ArchiveFile[] = [];

  try {
    for (let index = 0; index < sourceFiles.length; index += 1) {
      const file = sourceFiles[index]!;
      const blob = await readMaterialFile(file.id);
      if (!blob) throw new Error(`Не найден файл «${file.name}».`);
      const path = `files/${encodeURIComponent(file.id)}`;
      const hash = await checksum(blob);
      files.push({
        id: file.id,
        name: file.name,
        type: file.type || blob.type || 'application/octet-stream',
        size: blob.size,
        checksum: hash,
        path,
      });
      await writer.add(path, new BlobReader(blob));
      onProgress?.(index + 1, sourceFiles.length);
    }

    const manifest: ArchiveManifest = {
      format: 'documents-backup',
      version: 1,
      exportedAt: new Date().toISOString(),
      backup,
      files,
    };
    await writer.add(MANIFEST_PATH, new TextReader(JSON.stringify(manifest, null, 2)));
    return { blob: await writer.close(), summary: summarize(backup, files) };
  } catch (error) {
    await writer.close().catch(() => undefined);
    throw error;
  }
}

async function openArchive(source: Blob) {
  const reader = new ZipReader(new BlobReader(source));
  const entries = await reader.getEntries();
  return { reader, entries };
}

export async function inspectFullBackup(source: File): Promise<InspectedBackup> {
  const { reader, entries } = await openArchive(source);
  try {
    const manifestEntry = entries.find((entry) => entry.filename === MANIFEST_PATH);
    if (!manifestEntry || !('getData' in manifestEntry)) {
      throw new Error('В архиве отсутствует manifest.json.');
    }
    const parsed: unknown = JSON.parse(await manifestEntry.getData(new TextWriter()));
    if (!isManifest(parsed)) throw new Error('Манифест резервной копии повреждён.');

    const entriesByName = new Map(entries.map((entry) => [entry.filename, entry]));
    for (const file of parsed.files) {
      const entry = entriesByName.get(file.path);
      if (!entry || !('getData' in entry)) {
        throw new Error(`В архиве отсутствует файл «${file.name}».`);
      }
      const blob = await entry.getData(new BlobWriter(file.type));
      if (blob.size !== file.size || (await checksum(blob)) !== file.checksum) {
        throw new Error(`Контрольная сумма файла «${file.name}» не совпадает.`);
      }
    }

    return { source, manifest: parsed, summary: summarize(parsed.backup, parsed.files) };
  } finally {
    await reader.close();
  }
}

export async function restoreFullBackup(
  inspected: InspectedBackup,
  onProgress?: (completed: number, total: number) => void,
) {
  const { reader, entries } = await openArchive(inspected.source);
  try {
    const entriesByName = new Map(entries.map((entry) => [entry.filename, entry]));
    for (let index = 0; index < inspected.manifest.files.length; index += 1) {
      const file = inspected.manifest.files[index]!;
      const entry = entriesByName.get(file.path);
      if (!entry || !('getData' in entry)) {
        throw new Error(`В архиве отсутствует файл «${file.name}».`);
      }
      const blob = await entry.getData(new BlobWriter(file.type));
      if (blob.size !== file.size || (await checksum(blob)) !== file.checksum) {
        throw new Error(`Файл «${file.name}» повреждён.`);
      }
      await saveMaterialBlob(file.id, blob);
      onProgress?.(index + 1, inspected.manifest.files.length);
    }
    restore(inspected.manifest.backup);
  } finally {
    await reader.close();
  }
}
