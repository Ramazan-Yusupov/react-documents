import { useState } from 'react';
import { FaChevronDown, FaChevronUp, FaPen, FaTrash } from 'react-icons/fa6';
import { planWidgetTitles, usePlanStore, type PlanWidget } from '@/entities/plan';
import { Button, Checkbox, IconButton, Input, Modal } from '@/shared/ui';

interface DayGoalWidgetProps {
  day: number;
  widget: PlanWidget;
  onDeleteClick?: () => void;
  collapsed?: boolean;
  onCollapseToggle?: () => void;
}

export function DayGoalWidget({
  day,
  widget,
  onDeleteClick,
  collapsed = false,
  onCollapseToggle,
}: DayGoalWidgetProps) {
  const [draft, setDraft] = useState<string | null>(null);
  const updateWidget = usePlanStore((state) => state.updateWidget);
  const { goal } = widget;
  const edit = () => setDraft(goal?.title ?? '');

  function save() {
    const title = draft?.trim();
    if (!title) return;
    if (title !== goal?.title)
      updateWidget(day, widget.id, { goal: { title, done: false } }, 'day');
    setDraft(null);
  }

  return (
    <section className="flex min-w-0 flex-col gap-2 rounded-2xl border-2 border-dotted border-amber-600 p-4 pl-10">
      <div className="flex items-center justify-between gap-2">
        {onCollapseToggle ? (
          <button
            type="button"
            className="flex min-w-0 flex-1 items-center gap-2 rounded-lg text-left outline-none focus-visible:ring-2 focus-visible:ring-blue-500/50"
            aria-expanded={!collapsed}
            aria-label={`${collapsed ? 'Развернуть' : 'Свернуть'} виджет ${planWidgetTitles['day-goal']}`}
            onClick={onCollapseToggle}
          >
            {collapsed ? (
              <FaChevronDown className="shrink-0 text-slate-500" size={12} />
            ) : (
              <FaChevronUp className="shrink-0 text-slate-500" size={12} />
            )}
            <h3 className="min-w-0 truncate font-medium text-blue-400">
              {planWidgetTitles['day-goal']}
            </h3>
          </button>
        ) : (
          <h3 className="min-w-0 truncate font-medium text-blue-400">
            {planWidgetTitles['day-goal']}
          </h3>
        )}
        {onDeleteClick && (
          <div className="flex shrink-0 gap-1">
            {goal && (
              <IconButton
                size="sm"
                variant="ghost"
                ariaLabel="Редактировать цель дня"
                icon={<FaPen />}
                onClick={edit}
              />
            )}
            <IconButton
              size="sm"
              variant="dangerGhost"
              ariaLabel="Удалить виджет Цель дня"
              icon={<FaTrash />}
              onClick={onDeleteClick}
            />
          </div>
        )}
      </div>
      {!collapsed &&
        (goal ? (
          <div className="min-w-0 wrap-anywhere">
            <Checkbox
              label={goal.title}
              checked={goal.done}
              disabled={!onDeleteClick}
              onChange={(event) =>
                updateWidget(
                  day,
                  widget.id,
                  { goal: { ...goal, done: event.target.checked } },
                  'day',
                )
              }
            />
          </div>
        ) : (
          onDeleteClick && (
            <Button size="sm" onClick={edit}>
              Задать цель
            </Button>
          )
        ))}
      {draft !== null && (
        <Modal open onClose={() => setDraft(null)} title="Цель дня">
          <form
            className="flex flex-col gap-3"
            onSubmit={(event) => {
              event.preventDefault();
              save();
            }}
          >
            <Input
              label="Моя цель"
              autoFocus
              value={draft}
              onChange={(event) => setDraft(event.target.value)}
            />
            <Button type="submit" variant="primary" disabled={!draft.trim()}>
              Сохранить
            </Button>
          </form>
        </Modal>
      )}
    </section>
  );
}
