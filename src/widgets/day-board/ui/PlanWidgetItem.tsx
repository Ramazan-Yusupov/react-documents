import { useCallback, useEffect, useRef, useState } from 'react';

import type { PlanWidget } from '@/entities/plan';
import { planWidgetTitles, usePlanStore } from '@/entities/plan';

import { Button, Card, IconButton, Modal, Typography } from '@/shared/ui';
import { FaPen, FaTrash } from 'react-icons/fa6';
import { DayGoalWidget } from './DayGoalWidget';

interface PlanWidgetItemProps {
  day: number;
  widget: PlanWidget;
}

export function PlanWidgetItem({ day, widget }: PlanWidgetItemProps) {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isNotesEditorOpen, setIsNotesEditorOpen] = useState(false);
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null);
  const notesDraft = draft?.base === widget.notes ? draft.text : widget.notes;
  const pendingSave = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const deleteWidget = usePlanStore((state) => state.deleteWidget);
  const updateWidgetNotes = usePlanStore((state) => state.updateWidgetNotes);

  const title = planWidgetTitles[widget.type];

  const flushNotes = useCallback(() => {
    window.clearTimeout(timer.current);
    const save = pendingSave.current;
    pendingSave.current = null;
    save?.();
  }, []);

  useEffect(() => {
    if (widget.type !== 'day-notes') return;
    window.addEventListener('pagehide', flushNotes);
    return () => {
      window.removeEventListener('pagehide', flushNotes);
      flushNotes();
    };
  }, [day, widget.id, widget.type, flushNotes]);

  function changeNotes(text: string) {
    setDraft({ base: widget.notes, text });
    window.clearTimeout(timer.current);
    pendingSave.current = () => {
      const state = usePlanStore.getState();
      const currentDay =
        state.dayOverrides[String(day)] ?? state.template.days.find((item) => item.day === day);
      const current = currentDay?.widgets.find((item) => item.id === widget.id);
      if (current?.notes === widget.notes && text !== widget.notes) {
        updateWidgetNotes(day, widget.id, text);
      }
      setDraft(null);
    };
    timer.current = window.setTimeout(flushNotes, 500);
  }

  function closeNotes() {
    flushNotes();
    setIsNotesEditorOpen(false);
  }

  const handleDelete = (scope: 'day' | 'all') => {
    deleteWidget(day, widget.id, scope);
    setIsDeleteOpen(false);
  };

  const openDelete = () => setIsDeleteOpen(true);

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {widget.type === 'day-goal' && <DayGoalWidget day={day} widget={widget} onDeleteClick={openDelete} />}
      {widget.type === 'day-notes' && (
        <Card classNameMain="border-2 border-dotted border-amber-600 rounded-2xl p-4 pl-10">
          <div className="flex items-center justify-between gap-3">
            <Typography
              as="h6"
              align="start"
              tone="accent"
              text={title}
              className="min-w-0 truncate"
            />

            <div className="flex shrink-0 items-center gap-2">
              <IconButton
                size="sm"
                variant="ghost"
                ariaLabel="Редактировать заметки дня"
                icon={<FaPen />}
                onClick={() => setIsNotesEditorOpen(true)}
              />

              <IconButton
                size="sm"
                variant="dangerGhost"
                ariaLabel="Удалить виджет заметок дня"
                icon={<FaTrash />}
                onClick={openDelete}
              />
            </div>
          </div>

          <div className="mt-3">
            {widget.notes.trim() ? (
              <p className="whitespace-pre-wrap wrap-anywhere text-sm text-slate-300">
                {widget.notes}
              </p>
            ) : (
              <Typography align="start" tone="muted">
                Пока нет заметок. Нажми «Редактировать», чтобы добавить текст.
              </Typography>
            )}
          </div>
        </Card>
      )}

      <Modal
        open={isDeleteOpen}
        onClose={() => setIsDeleteOpen(false)}
        title={`Удалить виджет «${title}»?`}
      >
        <div className="flex flex-col gap-3">
          <Button fullWidth variant="danger" onClick={() => handleDelete('day')}>
            Удалить из этого дня
          </Button>

          <Button fullWidth variant="dangerOutline" onClick={() => handleDelete('all')}>
            Удалить из всех дней
          </Button>

          <Button variant="ghost" fullWidth onClick={() => setIsDeleteOpen(false)}>
            Отмена
          </Button>
        </div>
      </Modal>

      <Modal
        open={isNotesEditorOpen}
        onClose={closeNotes}
        title="Заметки дня"
        size="lg"
      >
        <div className="flex flex-col gap-3">
          <label className="flex flex-col gap-2">
            <span className="text-sm font-medium text-slate-300">Текст заметки</span>

            <textarea
              value={notesDraft}
              onChange={(event) => changeNotes(event.target.value)}
              placeholder="Запиши важные мысли, планы или итоги дня..."
              rows={8}
              className="w-full resize-y rounded-xl border border-slate-700 bg-slate-900 px-3 py-2 text-sm text-slate-100 outline-none transition focus:border-blue-500"
            />
          </label>

          <Typography align="start" tone="muted">
            Изменения сохраняются автоматически.
          </Typography>

          <div className="flex flex-col gap-2">
            <Button fullWidth variant="dangerOutline" onClick={() => changeNotes('')} disabled={!notesDraft}>
              Очистить заметки
            </Button>

            <Button fullWidth variant="primary" onClick={closeNotes}>
              Готово
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
