import { lazy, Suspense, useEffect, useMemo, useRef, useState } from 'react';
import {
  FaArrowLeft,
  FaChevronLeft,
  FaChevronRight,
  FaDownload,
  FaMagnifyingGlass,
  FaRotate,
} from 'react-icons/fa6';
import { Link, useParams, useSearchParams } from 'react-router-dom';

import type { MaterialFile } from '@/entities/plan';
import { usePlanStore } from '@/entities/plan';
import { isTaskComplete, useProgressStore } from '@/entities/progress';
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
  readMaterialFile,
  recoverMaterialFile,
  type ConvertedFilePreview as ConvertedFilePreviewData,
} from '@/features/material-files';
import { useRecentMaterials } from '@/features/recent-materials';
import { addDays, formatShortDate } from '@/shared/lib';
import { Badge, Button, Card, Input, Typography, toast } from '@/shared/ui';

const PresentationPreview = lazy(loadPresentationPreview);
const ArchivePreview = lazy(loadArchivePreview);
const TiffPreview = lazy(loadTiffPreview);

export function MaterialPage() {
  const params = useParams<{ day: string; materialId: string }>();
  const [searchParams] = useSearchParams();
  const dayNumber = Number(params.day);
  const activityStartDate = useProgressStore((state) => state.startDate);
  const calendarStartDate = usePlanStore((state) => state.calendarStartDate) ?? activityStartDate;
  const dateLabel = formatShortDate(addDays(calendarStartDate, dayNumber - 1));
  const planDay = usePlanStore(
    (state) =>
      state.dayOverrides[String(dayNumber)] ??
      state.template.days.find((item) => item.day === dayNumber),
  );
  const material = planDay?.tasks.find((item) => item.id === params.materialId);
  const materialFiles = material?.files ?? [];
  const group = material ? planDay?.groups.find((item) => item.id === material.groupId) : undefined;
  const completed = useProgressStore((state) => state.completed);
  const toggleTask = useProgressStore((state) => state.toggleTask);
  const checked = material ? isTaskComplete(material, { completed, quantities: {} }) : false;
  const requestedFileId = searchParams.get('file') ?? '';
  const highlightRequestedFile = searchParams.get('highlight') === '1';
  const initialFileId = materialFiles.some((file) => file.id === requestedFileId)
    ? requestedFileId
    : (materialFiles[0]?.id ?? '');
  const [selection, setSelection] = useState({
    materialId: params.materialId,
    fileId: initialFileId,
  });
  const selectedId = selection.materialId === params.materialId ? selection.fileId : initialFileId;
  const setSelectedId = (fileId: string) => setSelection({ materialId: params.materialId, fileId });
  const [fileQuery, setFileQuery] = useState('');
  const fileListRef = useRef<HTMLDivElement>(null);
  const selectedFile = materialFiles.find((item) => item.id === selectedId) ?? materialFiles[0];
  const selectedIndex = selectedFile
    ? materialFiles.findIndex((item) => item.id === selectedFile.id)
    : -1;
  const normalizedQuery = fileQuery.trim().toLocaleLowerCase('ru-RU');
  const filteredFiles =
    materialFiles
      .map((file, index) => ({ file, index }))
      .filter(({ file }) => file.name.toLocaleLowerCase('ru-RU').includes(normalizedQuery)) ?? [];

  useEffect(() => {
    if (material) useRecentMaterials.getState().record(dayNumber, material.id);
  }, [dayNumber, material]);

  function selectOffset(offset: number) {
    if (!materialFiles.length || selectedIndex < 0) return;
    const nextIndex = Math.min(Math.max(selectedIndex + offset, 0), materialFiles.length - 1);
    setSelectedId(materialFiles[nextIndex]!.id);
  }

  async function downloadFile(file: MaterialFile) {
    try {
      const blob = await readMaterialFile(file.id, {
        fileName: file.name,
        mimeType: file.type,
        materialId: material!.id,
        day: dayNumber,
      });
      if (!blob) {
        toast.error('Файл недоступен на этом устройстве.');
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = file.name;
      link.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 0);
    } catch {
      toast.error('Не удалось скачать файл.');
    }
  }

  useEffect(() => {
    fileListRef.current
      ?.querySelector<HTMLElement>('[aria-current="true"]')
      ?.scrollIntoView({ block: 'nearest' });
  }, [selectedId, fileQuery]);

  if (!material || !planDay)
    return (
      <Card title="Материал не найден">
        <Typography align="start" tone="muted">
          Возможно, материал был удалён или ссылка устарела.
        </Typography>
        <Link className="text-blue-400" to={`/?day=${Number.isInteger(dayNumber) ? dayNumber : 1}`}>
          Вернуться к списку
        </Link>
      </Card>
    );

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Link
        to={`/?day=${dayNumber}`}
        className="flex w-fit items-center gap-2 rounded-lg text-sm text-gray-400 hover:text-white"
      >
        <FaArrowLeft /> Назад к {dateLabel}
      </Link>

      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <Typography as="h2" align="start" className="wrap-anywhere">
            {material.title}
          </Typography>
          <Typography align="start" tone="muted">
            {dateLabel}
            {group ? ` · Карточка «${group.title}»` : ' · Отдельный материал'}
          </Typography>
        </div>
        <Button variant={checked ? 'secondary' : 'primary'} onClick={() => toggleTask(material.id)}>
          {checked ? 'Проверено' : 'Отметить проверенным'}
        </Button>
      </header>

      <div className="grid min-w-0 items-start gap-4 lg:grid-cols-[minmax(0,1fr)_17rem]">
        <section
          className={`min-w-0 rounded-2xl border border-slate-700 bg-slate-950/60 p-3 sm:p-4 ${highlightRequestedFile && selectedFile?.id === requestedFileId ? 'search-target-highlight' : ''}`}
        >
          {materialFiles.length > 0 && (
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <p
                    className="max-w-full truncate text-sm font-medium leading-none"
                    title={selectedFile?.name}
                  >
                    {selectedFile?.name}
                  </p>
                  {selectedFile &&
                    (() => {
                      const fileType = selectedFile.type || 'Неизвестный формат';
                      const shortFileType =
                        fileType.length > 30 ? `${fileType.slice(0, 30)}…` : fileType;

                      return (
                        <span className="min-w-0" title={fileType}>
                          <Badge
                            size="sm"
                            color="gray"
                            className="max-w-full self-center whitespace-nowrap leading-none"
                            text={shortFileType}
                          />
                        </span>
                      );
                    })()}
                </div>
                <p className="text-xs text-gray-500">
                  Файл {selectedIndex + 1} из {materialFiles.length}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-1">
                {selectedFile && (
                  <Button
                    size="sm"
                    variant="outline"
                    icon={<FaDownload />}
                    onClick={() => void downloadFile(selectedFile)}
                  >
                    Скачать оригинал
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Предыдущий файл"
                  disabled={selectedIndex <= 0}
                  onClick={() => selectOffset(-1)}
                >
                  <FaChevronLeft />
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  aria-label="Следующий файл"
                  disabled={selectedIndex >= materialFiles.length - 1}
                  onClick={() => selectOffset(1)}
                >
                  <FaChevronRight />
                </Button>
              </div>
            </div>
          )}

          <div className="scrollbar-styled mb-4 flex gap-2 overflow-x-auto pb-2 lg:hidden">
            {materialFiles.map((file, index) => (
              <FileButton
                key={file.id}
                file={file}
                index={index}
                selected={selectedFile?.id === file.id}
                highlighted={highlightRequestedFile && requestedFileId === file.id}
                onSelect={() => setSelectedId(file.id)}
                compact
              />
            ))}
          </div>

          {selectedFile ? (
            <FilePreview
              key={selectedFile.id}
              file={selectedFile}
              materialId={material.id}
              day={dayNumber}
            />
          ) : (
            <div className="flex min-h-72 items-center justify-center rounded-xl border border-dashed border-slate-800 p-6 text-center text-gray-500">
              У этого материала пока нет прикреплённых файлов. Добавьте их через кнопку
              редактирования материала.
            </div>
          )}
        </section>

        <aside className="sticky top-24 hidden max-h-[45dvh] min-w-0 flex-col overflow-hidden rounded-2xl border border-slate-700 bg-slate-950/60 lg:flex">
          <div className="shrink-0 border-b border-white/10 p-3">
            <p className="font-medium">Прикреплённые файлы</p>
            <p className="mb-2 text-xs text-gray-500">
              {normalizedQuery ? `${filteredFiles.length} найдено · ` : ''}
              {materialFiles.length} из 50
            </p>
            <Input
              aria-label="Поиск файлов по названию"
              placeholder="Поиск файла..."
              value={fileQuery}
              onChange={(event) => setFileQuery(event.target.value)}
              onClear={() => setFileQuery('')}
              iconLeft={<FaMagnifyingGlass size={12} />}
              className="h-9 py-1.5 text-xs"
            />
          </div>
          <div
            ref={fileListRef}
            className="scrollbar-styled grid min-h-0 gap-1 overflow-y-auto overscroll-contain p-2"
          >
            {filteredFiles.map(({ file, index }) => (
              <FileButton
                key={file.id}
                file={file}
                index={index}
                selected={selectedFile?.id === file.id}
                highlighted={highlightRequestedFile && requestedFileId === file.id}
                onSelect={() => setSelectedId(file.id)}
              />
            ))}
            {!materialFiles.length && (
              <p className="p-3 text-sm text-gray-500">Файлы не прикреплены.</p>
            )}
            {materialFiles.length > 0 && !filteredFiles.length && (
              <p className="p-3 text-center text-sm text-gray-500">
                По вашему запросу файлов не найдено.
              </p>
            )}
          </div>
        </aside>
      </div>
    </div>
  );
}

function FileButton({
  file,
  index,
  selected,
  highlighted = false,
  onSelect,
  compact = false,
}: {
  file: MaterialFile;
  index: number;
  selected: boolean;
  highlighted?: boolean;
  onSelect: () => void;
  compact?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      aria-current={selected ? 'true' : undefined}
      className={`flex min-w-0 items-center gap-2 rounded-xl border text-left text-sm transition ${compact ? 'w-52 shrink-0 border-dashed px-3 py-2' : 'w-full px-2.5 py-2'} ${selected ? 'border-blue-400 bg-blue-500/15 text-white' : 'border-transparent text-gray-300 hover:border-slate-700 hover:bg-white/5'} ${highlighted ? 'search-target-highlight' : ''}`}
    >
      <span className="w-5 shrink-0 text-right text-[10px] tabular-nums text-gray-500">
        {index + 1}
      </span>
      <FileTypeIcon file={file} />
      <span className="min-w-0 flex-1 truncate" title={file.name}>
        {file.name}
      </span>
    </button>
  );
}

function FilePreview({
  file,
  materialId,
  day,
}: {
  file: MaterialFile;
  materialId: string;
  day: number;
}) {
  const [blob, setBlob] = useState<Blob | null | undefined>(undefined);
  const [text, setText] = useState('');
  const [converted, setConverted] = useState<ConvertedFilePreviewData | null | undefined>(
    undefined,
  );
  const [conversionError, setConversionError] = useState(false);
  const [recoveryRevision, setRecoveryRevision] = useState(0);
  const [isRecovering, setIsRecovering] = useState(false);
  const recoveryInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    void readMaterialFile(file.id, {
      fileName: file.name,
      mimeType: file.type,
      materialId,
      day,
    })
      .then(async (value) => {
        if (!active) return;
        setBlob(value);
        if (!value) return;
        if (isPlainTextFile(file)) setText(await value.text());
        if (isConvertibleFile(file)) {
          try {
            const preview = await convertFileForPreview(file, value);
            if (active) setConverted(preview);
          } catch {
            if (active) {
              setConverted(null);
              setConversionError(true);
            }
          }
        }
      })
      .catch(() => active && setBlob(null));
    return () => {
      active = false;
    };
  }, [day, file, materialId, recoveryRevision]);

  async function recoverFile(source: File) {
    setIsRecovering(true);
    try {
      const result = await recoverMaterialFile(day, materialId, file, source);
      if (result.warning) toast.error(result.warning);
      else
        toast.success(
          result.cloud
            ? 'Файл восстановлен локально и в облаке.'
            : 'Файл восстановлен на этом устройстве.',
        );
      setBlob(undefined);
      setText('');
      setConverted(undefined);
      setConversionError(false);
      setRecoveryRevision((revision) => revision + 1);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось восстановить файл.');
    } finally {
      setIsRecovering(false);
      if (recoveryInputRef.current) recoveryInputRef.current.value = '';
    }
  }

  const fileKind = getFileKind(file);
  const previewBlob = useMemo(() => {
    if (!blob) return blob;
    if (fileKind === 'pdf' && blob.type !== 'application/pdf') {
      return new Blob([blob], { type: 'application/pdf' });
    }
    return blob;
  }, [blob, fileKind]);
  const url = useMemo(() => (previewBlob ? URL.createObjectURL(previewBlob) : ''), [previewBlob]);
  useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url],
  );

  if (blob === undefined)
    return (
      <div role="status" className="flex min-h-72 items-center justify-center text-gray-400">
        Загрузка файла…
      </div>
    );
  if (!blob)
    return (
      <div
        role="alert"
        className="flex min-h-72 flex-col items-center justify-center gap-4 p-6 text-center text-red-300"
      >
        <div>
          <p>Оригинал файла отсутствует локально и в облаке.</p>
          <p className="mt-1 text-sm text-gray-500">
            Материал и метаданные сохранены. Выберите исходный файл, чтобы восстановить его под тем
            же ID на всех устройствах.
          </p>
        </div>
        <Button
          variant="secondary"
          icon={<FaRotate />}
          isLoading={isRecovering}
          onClick={() => recoveryInputRef.current?.click()}
        >
          Восстановить оригинал
        </Button>
        <input
          ref={recoveryInputRef}
          type="file"
          className="sr-only"
          accept={file.name.includes('.') ? `.${file.name.split('.').pop()}` : undefined}
          onChange={(event) => {
            const source = event.target.files?.[0];
            if (source) void recoverFile(source);
          }}
        />
        <p className="max-w-xl truncate text-xs text-gray-600" title={file.name}>
          Ожидается: {file.name}
        </p>
      </div>
    );

  return (
    <div className="flex flex-col gap-3">
      {fileKind === 'pdf' && (
        <iframe
          src={url}
          title={`Предпросмотр ${file.name}`}
          className="block h-[70dvh] min-h-96 w-full rounded-xl border-0 bg-white"
        />
      )}
      {fileKind === 'image' && !isTiffFile(file) && (
        <div className="flex h-[min(68dvh,45rem)] min-h-96 w-full items-center justify-center overflow-hidden rounded-xl bg-slate-900 p-3">
          <img src={url} alt={file.name} className="h-full w-full object-contain" />
        </div>
      )}
      {isTiffFile(file) && (
        <Suspense fallback={<PreviewLoader text="Загрузка TIFF-декодера…" />}>
          <TiffPreview blob={blob} name={file.name} />
        </Suspense>
      )}
      {fileKind === 'archive' && (
        <Suspense fallback={<PreviewLoader text="Загрузка просмотрщика архивов…" />}>
          <ArchivePreview blob={blob} />
        </Suspense>
      )}
      {fileKind === 'audio' && (
        <div className="flex min-h-72 items-center justify-center rounded-xl bg-slate-900 p-6">
          <audio controls preload="metadata" src={url} className="w-full max-w-2xl">
            Ваш браузер не поддерживает воспроизведение аудио.
          </audio>
        </div>
      )}
      {fileKind === 'video' && (
        <div className="flex h-[min(70dvh,48rem)] min-h-96 items-center justify-center overflow-hidden rounded-xl bg-black">
          <video controls preload="metadata" src={url} className="max-h-full max-w-full">
            Ваш браузер не поддерживает воспроизведение видео.
          </video>
        </div>
      )}
      {isBrowserPresentationFile(file) && (
        <Suspense
          fallback={
            <div role="status" className="flex min-h-72 items-center justify-center text-gray-400">
              Загрузка просмотрщика презентаций…
            </div>
          }
        >
          <PresentationPreview blob={blob} />
        </Suspense>
      )}
      {isPlainTextFile(file) && (
        <pre className="scrollbar-styled max-h-[70dvh] min-h-72 overflow-auto whitespace-pre-wrap wrap-anywhere rounded-xl bg-slate-900 p-4 text-sm text-slate-200">
          {text}
        </pre>
      )}
      {isConvertibleFile(file) && converted === undefined && (
        <div role="status" className="flex min-h-72 items-center justify-center text-gray-400">
          Преобразование документа…
        </div>
      )}
      {converted && <ConvertedPreview preview={converted} />}
      {conversionError && (
        <div
          role="alert"
          className="flex min-h-72 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-red-500/40 p-6 text-center text-red-200"
        >
          <p>Не удалось преобразовать этот файл для просмотра.</p>
          <p className="text-sm text-gray-500">Оригинал не повреждён и доступен для скачивания.</p>
        </div>
      )}
      {!isDirectPreview(file) && (
        <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-xl border border-dashed border-slate-700 p-6 text-center">
          <FileTypeIcon file={file} size={36} />
          <p>Предпросмотр этого формата появится после подключения сервера конвертации.</p>
          <p className="text-sm text-gray-500">Оригинал сохранён и доступен для скачивания.</p>
        </div>
      )}
    </div>
  );
}

function isPlainTextFile(file: MaterialFile) {
  return ['text', 'code'].includes(getFileKind(file)) && !isMarkdownFile(file);
}

function isConvertibleFile(file: MaterialFile) {
  return (
    isMarkdownFile(file) || isDocxFile(file) || isLegacyDocFile(file) || isSpreadsheetFile(file)
  );
}

function isDirectPreview(file: MaterialFile) {
  return (
    ['pdf', 'image', 'audio', 'video', 'archive'].includes(getFileKind(file)) ||
    isBrowserPresentationFile(file) ||
    isPlainTextFile(file) ||
    isConvertibleFile(file)
  );
}

function isTiffFile(file: MaterialFile) {
  return /\.tiff?$/i.test(file.name) || file.type.toLowerCase() === 'image/tiff';
}

function PreviewLoader({ text }: { text: string }) {
  return (
    <div role="status" className="flex min-h-72 items-center justify-center text-gray-400">
      {text}
    </div>
  );
}
