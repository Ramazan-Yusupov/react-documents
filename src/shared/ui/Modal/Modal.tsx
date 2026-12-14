import * as Dialog from '@radix-ui/react-dialog';
import { cn } from '@/shared/lib';
import { type ReactNode } from 'react';
import { FaXmark } from 'react-icons/fa6';
import { IconButton } from '../Buttons/IconButton';
import { Typography } from '../Typography/Typography';

interface ModalProps {
  open: boolean;
  onClose: () => void;
  title?: string;
  children: ReactNode;
  footer?: ReactNode;
  size?: 'sm' | 'md' | 'lg';
  closeOnBackdrop?: boolean;
  className?: string;
  bodyClassName?: string;
}

// Каждый размер примерно на 100 px шире прежнего. На узком экране модалка
// по-прежнему ограничена доступной шириной окна.
const sizes = { sm: 'max-w-[30rem]', md: 'max-w-[34rem]', lg: 'max-w-[48rem]' };

export function Modal({
  open,
  onClose,
  title,
  children,
  footer,
  size = 'md',
  closeOnBackdrop = true,
  className,
  bodyClassName,
}: ModalProps) {
  return (
    <Dialog.Root
      open={open}
      onOpenChange={(value) => {
        if (!value) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[100] bg-black/70 backdrop-blur-sm" />
        <Dialog.Content
          onPointerDownOutside={(event) => {
            if (!closeOnBackdrop) event.preventDefault();
          }}
          onInteractOutside={(event) => {
            if (!closeOnBackdrop) event.preventDefault();
          }}
          className={cn(
            'fixed left-1/2 top-1/2 z-[110] flex max-h-[85dvh] w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 flex-col overflow-hidden rounded-2xl border border-white/10 bg-neutral-900 p-0 text-white shadow-2xl outline-none',
            sizes[size],
            className,
          )}
        >
          <div className="flex shrink-0 items-center justify-between gap-3 px-5 pb-3 pt-5">
            {title ? (
              <Dialog.Title asChild>
                <Typography as="h5" align="start" text={title} />
              </Dialog.Title>
            ) : (
              <Dialog.Title className="sr-only">Диалог</Dialog.Title>
            )}
            <Dialog.Close asChild>
              <IconButton size="sm" variant="ghost" ariaLabel="Закрыть" icon={<FaXmark />} />
            </Dialog.Close>
          </div>
          <div
            className={cn(
              'scrollbar-styled flex min-h-0 min-w-0 flex-1 flex-col overflow-x-hidden overflow-y-auto overscroll-contain px-5 pb-5',
              bodyClassName,
            )}
          >
            <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-4">{children}</div>
          </div>
          {footer && (
            <div className="flex shrink-0 items-center justify-end gap-2 border-t border-white/10 p-5">
              {footer}
            </div>
          )}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
