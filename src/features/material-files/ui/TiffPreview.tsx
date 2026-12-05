import { useEffect, useRef, useState } from 'react';
import * as UTIF from 'utif';

export function TiffPreview({ blob, name }: { blob: Blob; name: string }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let active = true;
    void blob
      .arrayBuffer()
      .then((buffer) => {
        const image = UTIF.decode(buffer)[0];
        const canvas = canvasRef.current;
        if (!active || !image || !canvas) throw new Error('TIFF image is empty');
        UTIF.decodeImage(buffer, image);
        const rgba = new Uint8ClampedArray(UTIF.toRGBA8(image));
        canvas.width = image.width;
        canvas.height = image.height;
        canvas.getContext('2d')?.putImageData(new ImageData(rgba, image.width, image.height), 0, 0);
      })
      .catch(() => active && setError(true));
    return () => {
      active = false;
    };
  }, [blob]);

  if (error)
    return (
      <div
        role="alert"
        className="flex min-h-72 items-center justify-center rounded-xl border border-dashed border-red-500/40 p-6 text-center text-red-200"
      >
        Не удалось декодировать TIFF-изображение.
      </div>
    );

  return (
    <div className="scrollbar-styled flex h-[min(68dvh,45rem)] min-h-96 w-full items-center justify-center overflow-auto rounded-xl bg-slate-900 p-3">
      <canvas ref={canvasRef} aria-label={name} className="max-h-full max-w-full object-contain" />
    </div>
  );
}
