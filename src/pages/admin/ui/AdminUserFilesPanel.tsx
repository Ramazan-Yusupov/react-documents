import type { MaterialFile } from '@/entities/plan';
import {
  getAdminMaterialFileUrl,
  getAdminMaterialFiles,
  type AdminMaterialFile,
  type AdminUser,
} from '@/features/admin';
import {
  ConvertedPreview,
  convertFileForPreview,
  FileTypeIcon,
  getFileKind,
  isBrowserPresentationFile,
  isDocxFile,
  isLegacyDocFile,
  isMarkdownFile,
  isSpreadsheetFile,
  loadArchivePreview,
  loadPresentationPreview,
  loadTiffPreview,
  type ConvertedFilePreview,
} from '@/features/material-files';
import { Button, Input, toast } from '@/shared/ui';
import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { FaArrowLeft, FaChevronLeft, FaChevronRight, FaDownload } from 'react-icons/fa6';

const PresentationPreview = lazy(loadPresentationPreview);
const ArchivePreview = lazy(loadArchivePreview);
const TiffPreview = lazy(loadTiffPreview);

export function AdminUserFilesPanel({
  user,
  reason,
  onBack,
}: {
  user: AdminUser;
  reason: string;
  onBack: () => void;
}) {
  const [files, setFiles] = useState<AdminMaterialFile[]>([]);
  const [total, setTotal] = useState(0);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    let active = true;
    void getAdminMaterialFiles(user.id, reason)
      .then((result) => {
        if (!active) return;
        setFiles(result.files);
        setTotal(result.total);
        setSelectedId(result.files[0]?.id ?? null);
      })
      .catch((error: unknown) => {
        if (active)
          toast.error(
            error instanceof Error ? error.message : 'Не удалось получить список файлов.',
          );
      })
      .finally(() => active && setIsLoading(false));
    return () => {
      active = false;
    };
  }, [reason, user.id]);

  const filtered = useMemo(() => {
    const query = search.trim().toLocaleLowerCase('ru-RU');
    if (!query) return files;
    return files.filter((file) =>
      [file.name, file.materialTitle, file.groupTitle, file.dayDate]
        .filter(Boolean)
        .some((value) => String(value).toLocaleLowerCase('ru-RU').includes(query)),
    );
  }, [files, search]);
  const selected = filtered.find((file) => file.id === selectedId) ?? filtered[0] ?? null;
  const selectedIndex = selected ? filtered.findIndex((file) => file.id === selected.id) : -1;

  const selectRelative = (offset: number) => {
    if (!filtered.length || selectedIndex < 0) return;
    const next = filtered[selectedIndex + offset];
    if (next) setSelectedId(next.id);
  };

  const download = async () => {
    if (!selected) return;
    try {
      const { url } = await getAdminMaterialFileUrl(user.id, selected.id, reason, true);
      const link = document.createElement('a');
      link.href = url;
      link.download = selected.name;
      link.rel = 'noopener';
      link.click();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось скачать файл.');
    }
  };

  return (
    <section className="overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60">
      <header className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 p-4 sm:p-5">
        <div>
          <h2 className="text-lg font-bold text-white">Материалы: {user.email}</h2>
          <p className="mt-1 text-xs text-gray-500">
            Только просмотр · {total} файлов · доступ записывается в журнал
          </p>
        </div>
        <Button size="sm" variant="ghost" icon={<FaArrowLeft />} onClick={onBack}>
          Назад
        </Button>
      </header>

      <div className="grid min-h-[34rem] lg:grid-cols-[minmax(0,1fr)_20rem]">
        <main className="min-w-0 p-4 sm:p-5">
          {selected ? (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate font-semibold text-white">{selected.name}</p>
                  <p className="mt-1 text-xs text-gray-500">
                    {selected.groupTitle || 'Без карточки'} · {selected.materialTitle || 'Материал'}{' '}
                    · {formatFileDate(selected.dayDate)} · {formatBytes(selected.size)}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Предыдущий файл"
                    disabled={selectedIndex <= 0}
                    onClick={() => selectRelative(-1)}
                  >
                    <FaChevronLeft />
                  </Button>
                  <Button size="sm" variant="secondary" icon={<FaDownload />} onClick={download}>
                    Скачать оригинал
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    aria-label="Следующий файл"
                    disabled={selectedIndex < 0 || selectedIndex >= filtered.length - 1}
                    onClick={() => selectRelative(1)}
                  >
                    <FaChevronRight />
                  </Button>
                </div>
              </div>
              <AdminFilePreview
                key={selected.id}
                userId={user.id}
                file={selected}
                reason={reason}
              />
            </>
          ) : (
            <div className="flex min-h-96 items-center justify-center text-center text-gray-500">
              {isLoading ? 'Загрузка файлов…' : 'Файлы не найдены.'}
            </div>
          )}
        </main>

        <aside className="border-t border-white/10 p-4 lg:border-l lg:border-t-0">
          <Input
            aria-label="Поиск файлов пользователя"
            placeholder="Файл, материал, карточка или дата…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
          <p className="my-3 text-xs text-gray-500">
            Показано: {filtered.length} из {total}
          </p>
          <div className="scrollbar-styled max-h-[60dvh] space-y-1 overflow-y-auto pr-1">
            {filtered.map((file, index) => (
              <button
                key={file.id}
                type="button"
                onClick={() => setSelectedId(file.id)}
                className={`flex w-full min-w-0 items-center gap-2 rounded-xl border px-3 py-2 text-left text-sm transition ${file.id === selected?.id ? 'border-blue-400 bg-blue-500/15 text-white' : 'border-transparent text-gray-300 hover:border-slate-700 hover:bg-white/5'}`}
              >
                <span className="w-5 shrink-0 text-right text-[10px] text-gray-600">
                  {index + 1}
                </span>
                <FileTypeIcon file={file} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate" title={file.name}>
                    {file.name}
                  </span>
                  <span className="block truncate text-[10px] text-gray-500">
                    {file.materialTitle || 'Материал'} · {formatFileDate(file.dayDate)}
                  </span>
                </span>
              </button>
            ))}
          </div>
        </aside>
      </div>
    </section>
  );
}

function AdminFilePreview({
  userId,
  file,
  reason,
}: {
  userId: string;
  file: AdminMaterialFile;
  reason: string;
}) {
  const [blob, setBlob] = useState<Blob | null | undefined>(undefined);
  const [text, setText] = useState('');
  const [converted, setConverted] = useState<ConvertedFilePreview | null | undefined>(undefined);
  const [error, setError] = useState('');
  const materialFile: MaterialFile = useMemo(
    () => ({
      id: file.id,
      name: file.name,
      type: file.type,
      size: file.size,
      createdAt: file.createdAt,
    }),
    [file.createdAt, file.id, file.name, file.size, file.type],
  );

  useEffect(() => {
    const controller = new AbortController();
    let active = true;
    void getAdminMaterialFileUrl(userId, file.id, reason)
      .then(({ url }) => fetch(url, { signal: controller.signal, cache: 'no-store' }))
      .then((response) => {
        if (!response.ok) throw new Error('Файл недоступен.');
        return response.blob();
      })
      .then(async (value) => {
        if (!active) return;
        setBlob(value);
        if (isPlainText(materialFile)) setText(await value.text());
        if (isConvertible(materialFile))
          setConverted(await convertFileForPreview(materialFile, value));
      })
      .catch((cause: unknown) => {
        if (!active || controller.signal.aborted) return;
        setBlob(null);
        setError(cause instanceof Error ? cause.message : 'Не удалось открыть файл.');
      });
    return () => {
      active = false;
      controller.abort();
      setBlob(null);
    };
  }, [file.id, materialFile, reason, userId]);

  const kind = getFileKind(materialFile);
  const previewBlob = useMemo(
    () =>
      blob && kind === 'pdf' && blob.type !== 'application/pdf'
        ? new Blob([blob], { type: 'application/pdf' })
        : blob,
    [blob, kind],
  );
  const url = useMemo(() => (previewBlob ? URL.createObjectURL(previewBlob) : ''), [previewBlob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  if (blob === undefined) return <PreviewState text="Безопасная загрузка файла…" />;
  if (!blob) return <PreviewState text={error || 'Файл недоступен или уже удалён.'} danger />;

  const tiff = /\.tiff?$/i.test(file.name) || file.type.toLowerCase() === 'image/tiff';
  const direct =
    ['pdf', 'image', 'audio', 'video', 'archive'].includes(kind) ||
    isBrowserPresentationFile(materialFile) ||
    isPlainText(materialFile) ||
    isConvertible(materialFile);
  return (
    <div className="flex flex-col gap-3">
      {kind === 'pdf' && (
        <iframe
          src={url}
          title={`Предпросмотр ${file.name}`}
          className="h-[65dvh] min-h-96 w-full rounded-xl border-0 bg-white"
        />
      )}
      {kind === 'image' && !tiff && (
        <div className="flex h-[65dvh] min-h-96 items-center justify-center rounded-xl bg-slate-900 p-3">
          <img src={url} alt={file.name} className="max-h-full max-w-full object-contain" />
        </div>
      )}
      {tiff && (
        <Suspense fallback={<PreviewState text="Загрузка TIFF…" />}>
          <TiffPreview blob={blob} name={file.name} />
        </Suspense>
      )}
      {kind === 'archive' && (
        <Suspense fallback={<PreviewState text="Чтение архива…" />}>
          <ArchivePreview blob={blob} />
        </Suspense>
      )}
      {kind === 'audio' && (
        <div className="flex min-h-72 items-center rounded-xl bg-slate-900 p-6">
          <audio controls src={url} className="w-full" />
        </div>
      )}
      {kind === 'video' && (
        <div className="flex h-[65dvh] min-h-96 items-center justify-center rounded-xl bg-black">
          <video controls src={url} className="max-h-full max-w-full" />
        </div>
      )}
      {isBrowserPresentationFile(materialFile) && (
        <Suspense fallback={<PreviewState text="Загрузка презентации…" />}>
          <PresentationPreview blob={blob} />
        </Suspense>
      )}
      {isPlainText(materialFile) && (
        <pre className="scrollbar-styled max-h-[65dvh] min-h-72 overflow-auto whitespace-pre-wrap rounded-xl bg-slate-900 p-4 text-sm text-slate-200">
          {text}
        </pre>
      )}
      {isConvertible(materialFile) && converted === undefined && (
        <PreviewState text="Преобразование документа…" />
      )}
      {converted && <ConvertedPreview preview={converted} />}
      {!direct && (
        <PreviewState text="Для этого формата доступно только безопасное скачивание оригинала." />
      )}
    </div>
  );
}

function isPlainText(file: MaterialFile) {
  return ['text', 'code'].includes(getFileKind(file)) && !isMarkdownFile(file);
}

function isConvertible(file: MaterialFile) {
  return (
    isMarkdownFile(file) || isDocxFile(file) || isLegacyDocFile(file) || isSpreadsheetFile(file)
  );
}

function PreviewState({ text, danger = false }: { text: string; danger?: boolean }) {
  return (
    <div
      role={danger ? 'alert' : 'status'}
      className={`flex min-h-72 items-center justify-center rounded-xl border border-dashed p-6 text-center ${danger ? 'border-red-500/40 text-red-300' : 'border-slate-700 text-gray-400'}`}
    >
      {text}
    </div>
  );
}

function formatBytes(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  const units = ['КБ', 'МБ', 'ГБ'];
  let value = bytes / 1024;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  return `${value.toLocaleString('ru-RU', { maximumFractionDigits: 1 })} ${units[unit]}`;
}

function formatFileDate(value: string | null) {
  if (!value) return 'дата не определена';
  const [year, month, day] = value.split('-');
  if (!year || !month || !day) return value;
  return `${day}.${month}.${year.slice(-2)}`;
}
