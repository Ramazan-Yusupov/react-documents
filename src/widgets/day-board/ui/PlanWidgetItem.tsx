import { useCallback, useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';

import type { PlanWidget } from '@/entities/plan';
import { getTodayPlanDay, planWidgetTitles, usePlanStore } from '@/entities/plan';

import { Button, Card, IconButton, Modal, Typography } from '@/shared/ui';
import { FaChevronDown, FaChevronUp, FaPen, FaTrash } from 'react-icons/fa6';
import { DayGoalWidget } from './DayGoalWidget';
import { isGroupCollapsed, useCollapsedGroups } from '../model/useCollapsedGroups';

interface PlanWidgetItemProps {
  day: number;
  widget: PlanWidget;
  highlighted?: boolean;
}

export function PlanWidgetItem({ day, widget, highlighted = false }: PlanWidgetItemProps) {
  const [isDeleteOpen, setIsDeleteOpen] = useState(false);
  const [isNotesEditorOpen, setIsNotesEditorOpen] = useState(false);
  const [draft, setDraft] = useState<{ base: string; text: string } | null>(null);
  const notesDraft = draft?.base === widget.notes ? draft.text : widget.notes;
  const pendingSave = useRef<(() => void) | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const [searchParams, setSearchParams] = useSearchParams();
  const collapsedItems = useCollapsedGroups((state) => state.collapsed);
  const toggleCollapsed = useCollapsedGroups((state) => state.toggle);
  const setCollapsed = useCollapsedGroups((state) => state.setCollapsed);
  const storedCollapsed = isGroupCollapsed(collapsedItems, day, widget.id);
  const collapsed = storedCollapsed && !highlighted;

  const deleteWidget = usePlanStore((state) => state.deleteWidget);
  const updateWidgetNotes = usePlanStore((state) => state.updateWidgetNotes);
  const isPastDay = usePlanStore((state) => day < getTodayPlanDay(state));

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
  const handleCollapseToggle = () => {
    if (highlighted) {
      setCollapsed(day, widget.id, true);
      const nextParams = new URLSearchParams(searchParams);
      nextParams.delete('highlight');
      setSearchParams(nextParams, { replace: true });
      return;
    }
    toggleCollapsed(day, widget.id);
  };

  return (
    <div className="flex min-w-0 flex-col gap-2">
      {widget.type === 'day-goal' && (
        <DayGoalWidget
          day={day}
          widget={widget}
          onDeleteClick={openDelete}
          collapsed={collapsed}
          onCollapseToggle={handleCollapseToggle}
        />
      )}
      {widget.type === 'day-notes' && (
        <Card classNameMain="border-2 border-dotted border-amber-600 rounded-2xl p-4 pl-10">
          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
              aria-expanded={!collapsed}
              aria-label={`${collapsed ? 'Развернуть' : 'Свернуть'} виджет ${title}`}
              onClick={handleCollapseToggle}
            >
              {collapsed ? (
                <FaChevronDown className="shrink-0 text-slate-500" size={12} />
              ) : (
                <FaChevronUp className="shrink-0 text-slate-500" size={12} />
              )}
              <Typography
                as="h6"
                align="start"
                tone="accent"
                text={title}
                className="min-w-0 truncate"
              />
            </button>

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

          {!collapsed && (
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
          )}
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

          {!isPastDay && (
            <Button fullWidth variant="dangerOutline" onClick={() => handleDelete('all')}>
              Удалить: сегодня → конец года
            </Button>
          )}

          {isPastDay && (
            <p className="text-xs text-gray-500">
              Массовое удаление недоступно для прошедшего дня.
            </p>
          )}

          <Button variant="ghost" fullWidth onClick={() => setIsDeleteOpen(false)}>
            Отмена
          </Button>
        </div>
      </Modal>

      <Modal open={isNotesEditorOpen} onClose={closeNotes} title="Заметки дня" size="lg">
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
            <Button
              fullWidth
              variant="dangerOutline"
              onClick={() => changeNotes('')}
              disabled={!notesDraft}
            >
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
