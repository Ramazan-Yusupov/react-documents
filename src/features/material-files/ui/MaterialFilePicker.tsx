import { useEffect, useState, type ChangeEvent, type DragEvent } from 'react';
import { FaPaperclip, FaTrash } from 'react-icons/fa6';

import { usePlanStore, type MaterialFile } from '@/entities/plan';
import { supabase } from '@/shared/config/supabase';
import { Button, IconButton, toast } from '@/shared/ui';
import { createContentIdentity, normalizeFileName } from '../model/fileIdentity';
import { indexMaterialFileText } from '../model/textExtraction';
import {
  ACCOUNT_MAX_FILES_PER_MATERIAL,
  ACCOUNT_MAX_FILE_SIZE_BYTES,
  calculateMaterialFileUsage,
  GUEST_MAX_FILES_PER_MATERIAL,
  GUEST_MAX_FILE_SIZE_BYTES,
  GUEST_STORAGE_LIMIT_BYTES,
} from '../model/localQuota';
import { readMaterialFile, saveMaterialFile } from '../model/storage';
import { FileTypeIcon } from './FileTypeIcon';

interface MaterialFilePickerProps {
  files: MaterialFile[];
  onChange: (files: MaterialFile[]) => void;
}

export function MaterialFilePicker({ files, onChange }: MaterialFilePickerProps) {
  const [isGuest, setIsGuest] = useState<boolean | null>(supabase ? null : true);

  useEffect(() => {
    if (!supabase) return;
    void supabase.auth.getSession().then(({ data }) => setIsGuest(!data.session?.user));
    const listener = supabase.auth.onAuthStateChange((_event, session) => {
      setIsGuest(!session?.user);
    });
    return () => listener.data.subscription.unsubscribe();
  }, []);

  async function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const guest = await hasGuestSession();
    setIsGuest(guest);
    const maxFiles = guest ? GUEST_MAX_FILES_PER_MATERIAL : ACCOUNT_MAX_FILES_PER_MATERIAL;
    const maxFileSize = guest ? GUEST_MAX_FILE_SIZE_BYTES : ACCOUNT_MAX_FILE_SIZE_BYTES;
    const available = maxFiles - files.length;
    if (available <= 0) {
      toast.error(`К материалу можно прикрепить не более ${maxFiles} файлов.`);
      return;
    }

    try {
      const metadata: MaterialFile[] = [];
      let localUsage = calculateMaterialFileUsage(usePlanStore.getState(), files);
      let rejected = 0;
      const knownNames = new Set(files.map((file) => normalizeFileName(file.name)));
      const knownContent = new Set(
        files.flatMap((file) =>
          file.checksum ? [createContentIdentity(file.name, file.checksum)] : [],
        ),
      );
      const duplicateNames: string[] = [];
      const duplicateContents: string[] = [];

      for (const existing of files) {
        if (existing.checksum) continue;
        const blob = await readMaterialFile(existing.id);
        const checksum = blob ? await calculateChecksum(blob) : null;
        if (checksum) knownContent.add(createContentIdentity(existing.name, checksum));
      }

      for (const file of incoming) {
        if (metadata.length >= available) break;
        if (file.size > maxFileSize) {
          toast.error(
            `Файл «${file.name}» превышает лимит ${formatFileSize(maxFileSize)}${guest ? ' для локального режима' : ''}.`,
          );
          rejected += 1;
          continue;
        }
        if (guest && localUsage + file.size > GUEST_STORAGE_LIMIT_BYTES) {
          toast.error(
            `Локальное хранилище заполнено: доступно ${formatFileSize(GUEST_STORAGE_LIMIT_BYTES)}. Удалите ненужные файлы или войдите в аккаунт.`,
          );
          rejected += 1;
          continue;
        }

        const normalizedName = normalizeFileName(file.name);
        if (knownNames.has(normalizedName)) {
          duplicateNames.push(file.name);
          continue;
        }

        const checksum = await calculateChecksum(file);
        const contentIdentity = checksum ? createContentIdentity(file.name, checksum) : null;
        if (contentIdentity && knownContent.has(contentIdentity)) {
          duplicateContents.push(file.name);
          continue;
        }

        const id = crypto.randomUUID();
        await saveMaterialFile(id, file);
        void indexMaterialFileText(id, file, file.name).catch(() => undefined);
        metadata.push({
          id,
          name: file.name,
          type: file.type,
          size: file.size,
          createdAt: new Date().toISOString(),
          ...(checksum ? { checksum } : {}),
        });
        knownNames.add(normalizedName);
        if (contentIdentity) knownContent.add(contentIdentity);
        localUsage += file.size;
      }

      if (metadata.length) onChange([...files, ...metadata]);
      if (duplicateNames.length)
        toast.info(`Пропущены файлы с одинаковым именем: ${duplicateNames.join(', ')}`);
      if (duplicateContents.length)
        toast.info(
          `Пропущены файлы с одинаковым содержимым и расширением: ${duplicateContents.join(', ')}`,
        );
      const processed =
        metadata.length + duplicateNames.length + duplicateContents.length + rejected;
      if (incoming.length > processed)
        toast.info(`Достигнут лимит: к материалу можно прикрепить до ${maxFiles} файлов.`);
    } catch {
      toast.error('Не удалось сохранить выбранные файлы в браузере.');
    }
  }

  function handleInput(event: ChangeEvent<HTMLInputElement>) {
    if (event.target.files) void addFiles(event.target.files);
    event.target.value = '';
  }

  function handleDrop(event: DragEvent<HTMLLabelElement>) {
    event.preventDefault();
    void addFiles(event.dataTransfer.files);
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <label
        onDragOver={(event) => event.preventDefault()}
        onDrop={handleDrop}
        className="flex cursor-pointer flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-slate-700 p-5 text-center transition hover:border-blue-500 hover:bg-blue-500/5"
      >
        <FaPaperclip className="text-blue-400" />
        <span className="text-sm font-medium">Прикрепить файлы</span>
        <span className="text-xs text-gray-400">
          Перетащите сюда или выберите на компьютере · до{' '}
          {isGuest ? GUEST_MAX_FILES_PER_MATERIAL : ACCOUNT_MAX_FILES_PER_MATERIAL} файлов · до{' '}
          {formatFileSize(isGuest ? GUEST_MAX_FILE_SIZE_BYTES : ACCOUNT_MAX_FILE_SIZE_BYTES)} каждый
        </span>
        <input className="sr-only" type="file" multiple onChange={handleInput} />
      </label>

      {isGuest && (
        <p className="text-xs text-gray-500">
          Локальный режим: занято{' '}
          {formatFileSize(calculateMaterialFileUsage(usePlanStore.getState(), files))} из{' '}
          {formatFileSize(GUEST_STORAGE_LIMIT_BYTES)}. Лимит действует на все материалы.
        </p>
      )}

      {files.length > 0 && (
        <div className="scrollbar-styled grid min-h-0 flex-1 gap-2 overflow-y-auto overscroll-contain pr-1">
          {files.map((file) => (
            <div
              key={file.id}
              className="flex min-w-0 items-center gap-2 rounded-xl border border-dashed border-slate-700 p-2.5"
            >
              <FileTypeIcon file={file} size={18} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm" title={file.name}>
                  {file.name}
                </p>
                <p className="text-xs text-gray-500">{formatFileSize(file.size)}</p>
              </div>
              <IconButton
                size="sm"
                variant="dangerGhost"
                ariaLabel={`Убрать файл ${file.name}`}
                icon={<FaTrash />}
                onClick={() => onChange(files.filter((item) => item.id !== file.id))}
              />
            </div>
          ))}
        </div>
      )}

      {files.length > 0 && (
        <Button size="sm" variant="ghost" onClick={() => onChange([])}>
          Убрать все файлы
        </Button>
      )}
    </div>
  );
}

async function hasGuestSession() {
  if (!supabase) return true;
  const { data } = await supabase.auth.getSession();
  return !data.session?.user;
}

async function calculateChecksum(blob: Blob): Promise<string | null> {
  if (!globalThis.crypto?.subtle) return null;
  const digest = await crypto.subtle.digest('SHA-256', await blob.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
