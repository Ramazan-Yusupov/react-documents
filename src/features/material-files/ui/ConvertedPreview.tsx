import { useState } from 'react';

import type { ConvertedFilePreview } from '../model/previewConverters';

export function ConvertedPreview({ preview }: { preview: ConvertedFilePreview }) {
  if (preview.kind === 'html') {
    return (
      <div className="space-y-2">
        {preview.warnings.length > 0 && (
          <p className="rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            Документ преобразован частично: некоторые сложные элементы могут выглядеть иначе, чем в
            оригинале.
          </p>
        )}
        <article
          className="document-preview scrollbar-styled"
          dangerouslySetInnerHTML={{ __html: preview.html }}
        />
      </div>
    );
  }

  return <SpreadsheetPreview sheets={preview.sheets} />;
}

function SpreadsheetPreview({
  sheets,
}: {
  sheets: Extract<ConvertedFilePreview, { kind: 'spreadsheet' }>['sheets'];
}) {
  const [selectedSheet, setSelectedSheet] = useState(0);
  const sheet = sheets[selectedSheet];

  if (!sheet)
    return (
      <div className="flex min-h-72 items-center justify-center rounded-xl border border-dashed border-slate-700 text-gray-400">
        В таблице нет листов.
      </div>
    );

  return (
    <div className="overflow-hidden rounded-xl border border-slate-700 bg-slate-950">
      {sheets.length > 1 && (
        <div className="scrollbar-styled flex gap-1 overflow-x-auto border-b border-slate-700 p-2">
          {sheets.map((item, index) => (
            <button
              key={`${item.name}-${index}`}
              type="button"
              onClick={() => setSelectedSheet(index)}
              className={`shrink-0 rounded-lg px-3 py-1.5 text-xs transition ${index === selectedSheet ? 'bg-blue-600 text-white' : 'bg-slate-900 text-gray-300 hover:bg-slate-800'}`}
            >
              {item.name}
            </button>
          ))}
        </div>
      )}
      {sheet.truncated && (
        <p className="border-b border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
          Для быстрой работы показаны первые 2 000 строк и 100 столбцов. Оригинал файла сохранён
          полностью.
        </p>
      )}
      <div className="scrollbar-styled max-h-[70dvh] min-h-72 overflow-auto">
        <table className="w-max min-w-full border-collapse text-left text-xs">
          <tbody>
            {sheet.rows.map((row, rowIndex) => (
              <tr key={rowIndex} className="border-b border-slate-800">
                <th className="sticky left-0 z-10 border-r border-slate-700 bg-slate-900 px-2 py-1.5 text-right font-normal text-gray-500">
                  {rowIndex + 1}
                </th>
                {row.map((cell, cellIndex) => (
                  <td
                    key={cellIndex}
                    className="max-w-80 whitespace-pre-wrap border-r border-slate-800 px-3 py-1.5 align-top text-slate-200"
                  >
                    {cell}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {!sheet.rows.length && <p className="p-8 text-center text-gray-500">Этот лист пуст.</p>}
      </div>
    </div>
  );
}
