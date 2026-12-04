import { cn } from '@/shared/lib';
import { createPortal } from 'react-dom';
import { FaXmark } from 'react-icons/fa6';
import { IconButton } from '../Buttons/IconButton';
import { type ToastTone, useToastStore } from './toast.store';

const toneStyles: Record<ToastTone, string> = {
  success: 'border-green-500/50',
  info: 'border-blue-500/50',
  error: 'border-red-500/50',
};

/** Рендерится один раз в корне приложения. */
export function Toaster() {
  const toasts = useToastStore((state) => state.toasts);
  const dismiss = useToastStore((state) => state.dismiss);

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-20 right-4 z-[200] flex w-[calc(100%-2rem)] max-w-sm flex-col items-end gap-2 md:bottom-6 md:right-6"
    >
      {toasts.map((item) => (
        <div
          key={item.id}
          role="status"
          className={cn(
            'pointer-events-auto flex items-center justify-between gap-3 rounded-xl border bg-neutral-900 px-4 py-3 text-sm text-white shadow-lg',
            toneStyles[item.tone],
          )}
        >
          <span className="min-w-0 wrap-anywhere">{item.message}</span>
          <IconButton
            className="shrink-0"
            size="sm"
            variant="ghost"
            ariaLabel="Закрыть уведомление"
            icon={<FaXmark />}
            onClick={() => dismiss(item.id)}
          />
        </div>
      ))}
    </div>,
    document.body,
  );
}
