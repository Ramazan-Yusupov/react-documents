import { useEffect, useState } from 'react';
import { ArchiveReader, libarchiveWasm } from 'libarchive-wasm';
import wasmUrl from 'libarchive-wasm/dist/libarchive.wasm?url';

type ArchiveEntry = { path: string; size: number; type: string; encrypted: boolean };

export function ArchivePreview({ blob }: { blob: Blob }) {
  const [entries, setEntries] = useState<ArchiveEntry[] | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void (async () => {
      const module = await libarchiveWasm({ locateFile: () => wasmUrl });
      const reader = new ArchiveReader(module, new Int8Array(await blob.arrayBuffer()));
      try {
        const result: ArchiveEntry[] = [];
        for (const entry of reader.entries()) {
          if (result.length >= 2_000) break;
          result.push({
            path: entry.getPathname(),
            size: entry.getSize(),
            type: entry.getFiletype(),
            encrypted: entry.isEncrypted(),
          });
          entry.skipData();
        }
        if (active) setEntries(result);
      } finally {
        reader.free();
      }
    })().catch(() => active && setError(true));
    return () => {
      active = false;
    };
  }, [blob]);

  if (error) return <PreviewError />;
  if (!entries)
    return (
      <div role="status" className="flex min-h-72 items-center justify-center text-gray-400">
        Чтение архива…
      </div>
    );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
      <div className="border-b border-slate-700 px-4 py-3 text-sm text-gray-300">
        Содержимое архива · {entries.length} элементов
      </div>
      <div className="scrollbar-styled max-h-[65dvh] min-h-72 overflow-auto">
        {entries.map((entry, index) => (
          <div
            key={`${entry.path}-${index}`}
            className="grid grid-cols-[2rem_minmax(0,1fr)_auto] items-center gap-2 border-b border-slate-800 px-3 py-2 text-sm"
          >
            <span className="text-right text-xs text-gray-600">{index + 1}</span>
            <span className="min-w-0 wrap-anywhere text-slate-200">
              {entry.path || 'Без имени'}
            </span>
            <span className="whitespace-nowrap text-xs text-gray-500">
              {entry.encrypted ? 'Зашифрован · ' : ''}
              {formatSize(entry.size)} · {entry.type}
            </span>
          </div>
        ))}
        {!entries.length && <p className="p-8 text-center text-gray-500">Архив пуст.</p>}
      </div>
    </div>
  );
}

function PreviewError() {
  return (
    <div
      role="alert"
      className="flex min-h-72 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-red-500/40 p-6 text-center text-red-200"
    >
      <p>Не удалось прочитать архив.</p>
      <p className="text-sm text-gray-500">
        Файл может быть повреждён, иметь пароль или неподдерживаемый метод сжатия.
      </p>
    </div>
  );
}

function formatSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${Math.ceil(bytes / 1024)} КБ`;
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`;
}
