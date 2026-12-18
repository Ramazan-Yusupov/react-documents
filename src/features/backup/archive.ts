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
  scope?: {
    kind: 'full' | 'period';
    fromDay?: number;
    toDay?: number;
    label?: string;
  };
  backup: ReturnType<typeof snapshot>;
  files: ArchiveFile[];
}

export interface BackupSelection {
  fromDay: number;
  toDay: number;
  label: string;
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
  isPeriod: boolean;
}

export type BackupRestoreMode = 'replace' | 'merge';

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

function mergeBackup(
  imported: ReturnType<typeof snapshot>,
  fileIdMap: Map<string, string>,
  archiveFiles: Map<string, ArchiveFile>,
) {
  const current = snapshot();
  const currentDays = new Map(
    effectiveDays(current).map((day) => [day.day, structuredClone(day)] as const),
  );
  const importedDays = effectiveDays(imported);
  const taskIdMap = new Map<string, string>();
  const originIdMap = new Map<string, string>();
  const widgetIdMap = new Map<string, string>();
  const seriesIdMap = new Map<string, string>();

  for (const day of importedDays) {
    for (const task of day.tasks) {
      taskIdMap.set(task.id, crypto.randomUUID());
      if (task.originId && !originIdMap.has(task.originId)) {
        originIdMap.set(task.originId, crypto.randomUUID());
      }
    }
    for (const widget of day.widgets) {
      widgetIdMap.set(widget.id, crypto.randomUUID());
      if (widget.seriesId && !seriesIdMap.has(widget.seriesId)) {
        seriesIdMap.set(widget.seriesId, crypto.randomUUID());
      }
    }
  }

  for (const sourceDay of importedDays) {
    const groupIdMap = new Map(sourceDay.groups.map((group) => [group.id, crypto.randomUUID()]));
    const groups = sourceDay.groups.map((group) => ({
      ...structuredClone(group),
      id: groupIdMap.get(group.id)!,
    }));
    const tasks = sourceDay.tasks.map((task) => ({
      ...structuredClone(task),
      id: taskIdMap.get(task.id)!,
      originId: task.originId ? originIdMap.get(task.originId) : undefined,
      groupId: task.groupId ? (groupIdMap.get(task.groupId) ?? null) : null,
      files: (task.files ?? []).map((file) => ({
        ...structuredClone(file),
        id: fileIdMap.get(file.id) ?? file.id,
        checksum: archiveFiles.get(file.id)?.checksum ?? file.checksum,
      })),
    }));
    const widgets = sourceDay.widgets.map((widget) => ({
      ...structuredClone(widget),
      id: widgetIdMap.get(widget.id)!,
      seriesId: widget.seriesId ? seriesIdMap.get(widget.seriesId) : undefined,
    }));
    const sourceOrder = sourceDay.contentOrder ?? [
      ...sourceDay.groups.map((group) => ({ type: 'group' as const, id: group.id })),
      ...sourceDay.tasks.map((task) => ({ type: 'task' as const, id: task.id })),
      ...sourceDay.widgets.map((widget) => ({ type: 'widget' as const, id: widget.id })),
    ];
    const contentOrder = sourceOrder.map((item) => ({
      ...item,
      id:
        item.type === 'group'
          ? (groupIdMap.get(item.id) ?? item.id)
          : item.type === 'task'
            ? (taskIdMap.get(item.id) ?? item.id)
            : (widgetIdMap.get(item.id) ?? item.id),
    }));
    const target = currentDays.get(sourceDay.day);
    if (target) {
      const targetOrder = target.contentOrder ?? [
        ...target.groups.map((group) => ({ type: 'group' as const, id: group.id })),
        ...target.tasks.map((task) => ({ type: 'task' as const, id: task.id })),
        ...target.widgets.map((widget) => ({ type: 'widget' as const, id: widget.id })),
      ];
      target.groups.push(...groups);
      target.tasks.push(...tasks);
      target.widgets.push(...widgets);
      target.contentOrder = [...targetOrder, ...contentOrder];
    } else {
      currentDays.set(sourceDay.day, {
        day: sourceDay.day,
        groups,
        tasks,
        widgets,
        contentOrder,
      });
    }
  }

  const completed = { ...current.progress.completed };
  const quantities = { ...(current.progress.quantities ?? {}) };
  for (const [oldId, newId] of taskIdMap) {
    if (imported.progress.completed[oldId]) completed[newId] = imported.progress.completed[oldId];
    const quantity = imported.progress.quantities?.[oldId];
    if (quantity !== undefined) quantities[newId] = quantity;
  }

  return {
    ...current,
    exportedAt: new Date().toISOString(),
    plan: {
      schemaVersion: Math.max(current.plan.schemaVersion, imported.plan.schemaVersion),
      calendarStartDate: current.plan.calendarStartDate ?? imported.plan.calendarStartDate,
      template: {
        ...current.plan.template,
        days: [...currentDays.values()].sort((left, right) => left.day - right.day),
      },
      dayOverrides: {},
    },
    progress: {
      ...current.progress,
      completed,
      quantities,
      microBreaks: { ...imported.progress.microBreaks, ...current.progress.microBreaks },
    },
  } satisfies ReturnType<typeof snapshot>;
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
  return createBackup(undefined, onProgress);
}

export async function createPeriodBackup(
  selection: BackupSelection,
  onProgress?: (completed: number, total: number) => void,
) {
  if (
    !Number.isSafeInteger(selection.fromDay) ||
    !Number.isSafeInteger(selection.toDay) ||
    selection.fromDay < 1 ||
    selection.toDay < selection.fromDay
  ) {
    throw new Error('Некорректный период резервной копии.');
  }
  return createBackup(selection, onProgress);
}

function selectBackupPeriod(
  source: ReturnType<typeof snapshot>,
  selection: BackupSelection,
): ReturnType<typeof snapshot> {
  const days = effectiveDays(source).filter(
    (day) => day.day >= selection.fromDay && day.day <= selection.toDay,
  );
  if (!days.length) throw new Error('В выбранном периоде нет доступных дней.');

  const taskIds = new Set(days.flatMap((day) => day.tasks.map((task) => task.id)));
  return {
    ...source,
    plan: {
      ...source.plan,
      template: { ...source.plan.template, days },
      dayOverrides: {},
    },
    progress: {
      ...source.progress,
      completed: Object.fromEntries(
        Object.entries(source.progress.completed).filter(([id]) => taskIds.has(id)),
      ),
      quantities: Object.fromEntries(
        Object.entries(source.progress.quantities ?? {}).filter(([id]) => taskIds.has(id)),
      ),
      microBreaks: Object.fromEntries(
        Object.entries(source.progress.microBreaks).filter(([day]) => {
          const value = Number(day);
          return value >= selection.fromDay && value <= selection.toDay;
        }),
      ),
    },
  };
}

async function createBackup(
  selection?: BackupSelection,
  onProgress?: (completed: number, total: number) => void,
) {
  const source = snapshot();
  const backup = selection ? selectBackupPeriod(source, selection) : source;
  const sourceFiles = collectFiles(selection ? effectiveDays(backup) : allStoredDays(backup));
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
      scope: selection
        ? {
            kind: 'period',
            fromDay: selection.fromDay,
            toDay: selection.toDay,
            label: selection.label,
          }
        : { kind: 'full' },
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

    return {
      source,
      manifest: parsed,
      summary: summarize(parsed.backup, parsed.files),
      isPeriod: parsed.scope?.kind === 'period',
    };
  } finally {
    await reader.close();
  }
}

export async function restoreFullBackup(
  inspected: InspectedBackup,
  onProgress?: (completed: number, total: number) => void,
  mode: BackupRestoreMode = 'replace',
) {
  const fileIdMap = new Map<string, string>();
  if (mode === 'merge') {
    for (const file of inspected.manifest.files) {
      // Метаданные с тем же checksum могут оставаться в плане после удаления
      // физического файла. Поэтому при объединении нельзя переиспользовать их
      // ID: восстановленный оригинал всегда получает собственный ID и заново
      // сохраняется локально, а затем синхронизируется с облаком.
      fileIdMap.set(file.id, crypto.randomUUID());
    }
  } else {
    for (const file of inspected.manifest.files) fileIdMap.set(file.id, file.id);
  }

  const { reader, entries } = await openArchive(inspected.source);
  const savedFileIds = new Set<string>();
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
      const targetId = fileIdMap.get(file.id)!;
      if (!savedFileIds.has(targetId)) {
        await saveMaterialBlob(targetId, blob);
        savedFileIds.add(targetId);
      }
      onProgress?.(index + 1, inspected.manifest.files.length);
    }
    if (mode === 'merge') {
      restore(
        mergeBackup(
          inspected.manifest.backup,
          fileIdMap,
          new Map(inspected.manifest.files.map((file) => [file.id, file])),
        ),
      );
    } else {
      restore(inspected.manifest.backup);
    }
  } finally {
    await reader.close();
  }
}
