import { useState } from 'react';
import { PptxViewer } from '@meshesha/pptxjs/react';

export function PresentationPreview({ blob }: { blob: Blob }) {
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');

  if (status === 'error') {
    return (
      <div
        role="alert"
        className="flex min-h-72 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-red-500/40 p-6 text-center text-red-200"
      >
        <p>Не удалось открыть эту презентацию.</p>
        <p className="text-sm text-gray-500">Оригинал не повреждён и доступен для скачивания.</p>
      </div>
    );
  }

  return (
    <div className="relative h-[min(70dvh,48rem)] min-h-96 overflow-hidden rounded-xl border border-slate-700 bg-slate-900">
      {status === 'loading' && (
        <div
          role="status"
          className="absolute inset-0 z-10 flex items-center justify-center bg-slate-950 text-gray-400"
        >
          Подготовка презентации…
        </div>
      )}
      <PptxViewer
        src={blob}
        className="h-full w-full"
        style={{ height: '100%', width: '100%' }}
        options={{ mode: 'slideshow', scale: 'contain', keyboard: true, textDirection: 'auto' }}
        onLoad={() => setStatus('ready')}
        onError={() => setStatus('error')}
      />
    </div>
  );
}
