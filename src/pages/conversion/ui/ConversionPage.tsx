import {
  clearCloudConversionHistory,
  convertFile,
  deleteCloudConversion,
  formatFileSize,
  getFileExtension,
  getCloudConversionDownloadUrl,
  getOutputFormats,
  loadCloudConversionHistory,
  loadConversionHistory,
  saveConversionHistory,
  startCloudConversion,
  waitForCloudConversion,
  type ConversionHistoryItem,
} from '@/features/file-conversion';
import { Button, Select, toast } from '@/shared/ui';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  FaArrowRightArrowLeft,
  FaArrowRotateRight,
  FaClockRotateLeft,
  FaDownload,
  FaFileArrowUp,
  FaTrash,
} from 'react-icons/fa6';

export function ConversionPage() {
  const inputRef = useRef<HTMLInputElement>(null);
  const retryTargetRef = useRef<{ inputName: string; outputFormat: string } | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [outputValue, setOutputValue] = useState('');
  const [isConverting, setIsConverting] = useState(false);
  const [history, setHistory] = useState(loadConversionHistory);
  const outputs = useMemo(() => (file ? getOutputFormats(file.name) : []), [file]);

  useEffect(() => {
    void loadCloudConversionHistory().then((cloudItems) => {
      if (!cloudItems.length) return;
      setHistory((current) => {
        const cloudIds = new Set(cloudItems.map((item) => item.cloudId));
        const next = [
          ...cloudItems,
          ...current.filter((item) => !item.cloudId || !cloudIds.has(item.cloudId)),
        ]
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
          .slice(0, 50);
        saveConversionHistory(next);
        return next;
      });
      for (const item of cloudItems.filter(
        (entry) => entry.status === 'processing' && entry.cloudId,
      )) {
        void waitForCloudConversion(item.cloudId!)
          .then((result) => {
            setHistory((current) => {
              const next = current.map((entry) =>
                entry.id === item.id
                  ? {
                      ...entry,
                      status:
                        result.status === 'finished' ? ('success' as const) : ('error' as const),
                      outputUrl: result.outputUrl,
                      message: result.error,
                    }
                  : entry,
              );
              saveConversionHistory(next);
              return next;
            });
          })
          .catch(() => undefined);
      }
    });
  }, []);

  const selectFile = (next: File | undefined) => {
    if (!next) return;
    setFile(next);
    const availableOutputs = getOutputFormats(next.name);
    const retryTarget = retryTargetRef.current;
    const retryOutput =
      retryTarget && availableOutputs.some((item) => item.value === retryTarget.outputFormat)
        ? retryTarget.outputFormat
        : undefined;
    setOutputValue(retryOutput || availableOutputs[0]?.value || '');
    if (retryTarget) {
      toast.info(
        next.name === retryTarget.inputName
          ? 'Файл выбран. Проверьте формат и запустите конвертацию.'
          : `Ожидался файл «${retryTarget.inputName}». Проверьте выбранный файл.`,
      );
      retryTargetRef.current = null;
    }
  };

  const addHistory = (item: ConversionHistoryItem) => {
    setHistory((current) => {
      const next = [item, ...current.filter((entry) => entry.id !== item.id)].slice(0, 50);
      saveConversionHistory(next);
      return next;
    });
  };

  const updateHistory = (id: string, changes: Partial<ConversionHistoryItem>) => {
    setHistory((current) => {
      const next = current.map((item) => (item.id === id ? { ...item, ...changes } : item));
      saveConversionHistory(next);
      return next;
    });
  };

  const handleConvert = async () => {
    if (!file) return;
    const output = outputs.find((item) => item.value === outputValue);
    if (!output) return;
    setIsConverting(true);
    const base = {
      id: crypto.randomUUID(),
      inputName: file.name,
      inputFormat: getFileExtension(file.name),
      outputFormat: output.value,
      inputSize: file.size,
      createdAt: new Date().toISOString(),
    };
    let activeHistoryId: string = base.id;
    try {
      if (output.mode === 'server') {
        const job = await startCloudConversion(file, output.value);
        const historyId = `cloud-${job.id}`;
        activeHistoryId = historyId;
        addHistory({
          ...base,
          id: historyId,
          cloudId: job.id,
          status: 'processing',
          provider: job.provider,
        });
        toast.info(
          job.provider === 'zamzar'
            ? 'Лимит CloudConvert исчерпан — включён бесплатный резервный сервис.'
            : 'Файл отправлен на сервер конвертации.',
        );
        const result = await waitForCloudConversion(job.id);
        if (result.status === 'error') throw new Error(result.error || 'Ошибка конвертации.');
        updateHistory(historyId, { status: 'success', outputUrl: result.outputUrl });
        toast.success('Серверная конвертация завершена.');
        if (result.outputUrl) window.open(result.outputUrl, '_blank', 'noopener,noreferrer');
        return;
      }
      const blob = await convertFile(file, output);
      addHistory({ ...base, outputSize: blob.size, status: 'success' });
      toast.success('Файл сконвертирован и скачан.');
    } catch (error) {
      const serverRequired = error instanceof Error && error.message === 'SERVER_REQUIRED';
      const message = serverRequired
        ? 'Для этого направления нужен сервер конвертации или OCR.'
        : error instanceof Error
          ? error.message
          : 'Не удалось выполнить конвертацию.';
      if (activeHistoryId.startsWith('cloud-'))
        updateHistory(activeHistoryId, { status: 'error', message });
      else addHistory({ ...base, status: serverRequired ? 'server-required' : 'error', message });
      if (serverRequired) toast.info(message);
      else toast.error(message);
    } finally {
      setIsConverting(false);
    }
  };

  const clearHistory = () => {
    if (!window.confirm('Удалить всю историю конвертаций и сохранённые результаты?')) return;
    setHistory([]);
    saveConversionHistory([]);
    void clearCloudConversionHistory();
  };

  const retryConversion = (item: ConversionHistoryItem) => {
    retryTargetRef.current = { inputName: item.inputName, outputFormat: item.outputFormat };
    if (file?.name === item.inputName) {
      const available = getOutputFormats(file.name);
      if (available.some((output) => output.value === item.outputFormat)) {
        setOutputValue(item.outputFormat);
        retryTargetRef.current = null;
        window.scrollTo({ top: 0, behavior: 'smooth' });
        toast.info('Формат восстановлен. Нажмите «Конвертировать».');
        return;
      }
    }
    inputRef.current?.click();
  };

  const deleteHistoryItem = async (item: ConversionHistoryItem) => {
    if (!window.confirm(`Удалить «${item.inputName}» из истории?`)) return;
    try {
      if (item.cloudId) await deleteCloudConversion(item.cloudId);
      setHistory((current) => {
        const next = current.filter((entry) => entry.id !== item.id);
        saveConversionHistory(next);
        return next;
      });
      toast.success('Запись и сохранённый результат удалены.');
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось удалить запись.');
    }
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <header>
        <h1 className="text-2xl font-bold text-white sm:text-3xl">Конвертация файлов</h1>
        <p className="mt-2 text-sm text-gray-400">
          Выберите файл и формат. Простые операции выполняются прямо в браузере.
        </p>
      </header>

      <section className="rounded-2xl border border-slate-700 bg-slate-950/60 p-4 sm:p-6">
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          onDragOver={(event) => event.preventDefault()}
          onDrop={(event) => {
            event.preventDefault();
            selectFile(event.dataTransfer.files[0]);
          }}
          className="flex min-h-52 w-full flex-col items-center justify-center gap-3 rounded-2xl border-2 border-dashed border-slate-600 bg-white/[0.02] px-4 text-center transition hover:border-blue-400 hover:bg-blue-500/5"
        >
          <FaFileArrowUp className="text-4xl text-blue-400" />
          <span className="font-semibold text-white">
            {file ? file.name : 'Выберите файл или перетащите сюда'}
          </span>
          <span className="text-sm text-gray-500">
            {file
              ? formatFileSize(file.size)
              : 'Форматы изображений, документов, таблиц, презентаций, аудио, видео и архивов'}
          </span>
        </button>
        <input
          ref={inputRef}
          type="file"
          className="hidden"
          onChange={(event) => selectFile(event.target.files?.[0])}
        />

        {file && (
          <div className="mt-5 grid items-end gap-3 sm:grid-cols-[1fr_auto_1fr_auto]">
            <div className="rounded-xl border border-white/10 bg-white/5 px-4 py-3">
              <span className="block text-xs text-gray-500">Исходный формат</span>
              <strong className="uppercase text-white">{getFileExtension(file.name)}</strong>
            </div>
            <FaArrowRightArrowLeft className="mx-auto mb-4 hidden text-gray-500 sm:block" />
            <Select
              label="Конвертировать в"
              value={outputValue}
              onChange={(event) => setOutputValue(event.target.value)}
              options={outputs.map((item) => ({ value: item.value, label: item.label }))}
            />
            <Button
              variant="primary"
              isLoading={isConverting}
              disabled={!outputValue}
              onClick={handleConvert}
            >
              Конвертировать
            </Button>
          </div>
        )}
        {file && outputs.find((item) => item.value === outputValue)?.mode === 'server' && (
          <p className="mt-3 rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-sm text-amber-200">
            Файл будет загружен в приватное хранилище и обработан сервером. Для PDF-сканов качество
            DOCX/XLSX зависит от OCR и структуры исходника. При исчерпанном лимите CloudConvert
            файлы до 1 МБ автоматически отправляются в резервный сервис Zamzar.
          </p>
        )}
      </section>

      <section className="rounded-2xl border border-slate-700 bg-slate-950/60">
        <div className="flex items-center justify-between gap-3 border-b border-white/10 p-4 sm:px-6">
          <div className="flex items-center gap-3">
            <FaClockRotateLeft className="text-blue-400" />
            <div>
              <h2 className="font-bold text-white">История конвертаций</h2>
              <p className="text-xs text-gray-500">Последние 50 локальных и облачных операций</p>
            </div>
          </div>
          {history.length > 0 && (
            <Button size="sm" variant="ghost" icon={<FaTrash />} onClick={clearHistory}>
              Очистить
            </Button>
          )}
        </div>
        {history.length === 0 ? (
          <p className="p-8 text-center text-sm text-gray-500">История пока пуста</p>
        ) : (
          <div className="divide-y divide-white/10">
            {history.map((item) => (
              <HistoryRow
                key={item.id}
                item={item}
                onRetry={retryConversion}
                onDelete={deleteHistoryItem}
              />
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function HistoryRow({
  item,
  onRetry,
  onDelete,
}: {
  item: ConversionHistoryItem;
  onRetry: (item: ConversionHistoryItem) => void;
  onDelete: (item: ConversionHistoryItem) => void;
}) {
  const tones = {
    success: 'text-green-400',
    processing: 'text-blue-400',
    'server-required': 'text-amber-400',
    error: 'text-red-400',
  };
  const labels = {
    success: 'Готово',
    processing: 'Обработка…',
    'server-required': 'Нужен сервер',
    error: 'Ошибка',
  };
  return (
    <article className="grid gap-2 p-4 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-center sm:px-6">
      <div className="min-w-0">
        <p className="truncate font-medium text-white">{item.inputName}</p>
        <p className="text-xs text-gray-500">
          {new Date(item.createdAt).toLocaleString('ru-RU')} · {formatFileSize(item.inputSize)}
          {item.outputSize ? ` → ${formatFileSize(item.outputSize)}` : ''}
          {item.provider === 'zamzar' ? ' · резерв Zamzar' : ''}
        </p>
        {item.message && item.status === 'error' && (
          <p className="mt-1 line-clamp-2 text-xs text-red-300" title={item.message}>
            {item.message}
          </p>
        )}
      </div>
      <div className="flex items-center gap-2 text-sm">
        <span className="uppercase text-gray-400">{item.inputFormat}</span>
        <FaArrowRightArrowLeft className="text-gray-600" />
        <span className="uppercase text-white">{item.outputFormat}</span>
      </div>
      <div className="flex items-center justify-between gap-3 sm:justify-end">
        <span className={`text-sm font-semibold ${tones[item.status]}`} title={item.message}>
          {labels[item.status]}
        </span>
        {item.status === 'success' && (item.outputUrl || item.cloudId) && (
          <DownloadResult item={item} />
        )}
        {item.status !== 'processing' && (
          <button
            type="button"
            onClick={() => onRetry(item)}
            aria-label="Повторить конвертацию"
            title="Повторить"
            className="rounded-lg p-2 text-gray-400 hover:bg-white/10 hover:text-white"
          >
            <FaArrowRotateRight />
          </button>
        )}
        <button
          type="button"
          onClick={() => onDelete(item)}
          aria-label="Удалить из истории"
          title="Удалить"
          className="rounded-lg p-2 text-red-400 hover:bg-red-500/10"
        >
          <FaTrash />
        </button>
      </div>
    </article>
  );
}

function DownloadResult({ item }: { item: ConversionHistoryItem }) {
  const [isLoading, setIsLoading] = useState(false);
  const download = async () => {
    setIsLoading(true);
    try {
      const url = item.cloudId ? await getCloudConversionDownloadUrl(item.cloudId) : item.outputUrl;
      if (!url) throw new Error('Ссылка на файл недоступна.');
      window.location.assign(url);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Не удалось скачать результат.');
    } finally {
      setIsLoading(false);
    }
  };
  return (
    <button
      type="button"
      onClick={download}
      disabled={isLoading}
      aria-label="Скачать результат"
      title="Скачать результат"
      className="rounded-lg p-2 text-blue-400 hover:bg-white/10 disabled:opacity-50"
    >
      <FaDownload className={isLoading ? 'animate-pulse' : ''} />
    </button>
  );
}
