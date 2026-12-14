import type { ReactNode } from 'react';
import { Button } from '@/shared/ui';

export function CreationPreview({
  children,
  day,
  disabled,
  onAdd,
  onCancel,
}: {
  children: ReactNode;
  day: number;
  disabled?: boolean;
  onAdd: () => void;
  onCancel: () => void;
}) {
  return (
    <section className="flex min-w-0 flex-col gap-3">
      <h2 className="font-medium">Предпросмотр</h2>
      <div className="min-w-0 space-y-2 wrap-anywhere rounded-xl border border-slate-700 p-4">
        {children}
      </div>
      <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={disabled} onClick={onAdd}>
          Добавить в день {day}
        </Button>
        <Button variant="ghost" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </section>
  );
}
