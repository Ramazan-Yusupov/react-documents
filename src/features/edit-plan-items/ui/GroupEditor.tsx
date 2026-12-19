import { useState } from 'react';
import { getTodayPlanDay, usePlanStore } from '@/entities/plan';
import type { EditScope, PlanGroup } from '@/entities/plan';
import { Button, IconButton, Input, Modal, toast } from '@/shared/ui';
import { FaPen, FaPlus, FaTrash } from 'react-icons/fa6';
import { CreationPreview } from './CreationPreview';
import { deleteMaterialFiles } from '@/features/material-files';

type EditorMode = 'add' | 'edit' | 'delete' | null;

interface GroupEditorProps {
  onFinishCreation?: () => void;
  day: number;
  group?: PlanGroup;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

export function GroupEditor({
  onFinishCreation,
  day,
  group,
  open,
  onOpenChange,
  hideTrigger = false,
}: GroupEditorProps) {
  const addGroup = usePlanStore((state) => state.addGroup);
  const updateGroup = usePlanStore((state) => state.updateGroup);
  const deleteGroup = usePlanStore((state) => state.deleteGroup);
  const isPastDay = usePlanStore((state) => day < getTodayPlanDay(state));

  const [mode, setMode] = useState<EditorMode>(null);
  const [title, setTitle] = useState(group?.title ?? '');
  const [itemsText, setItemsText] = useState('');
  const titleField = (
    <Input
      label="Название карточки"
      placeholder="Например, Учёба"
      value={title}
      onChange={(event) => setTitle(event.target.value)}
      autoFocus={!onFinishCreation}
      maxLength={40}
    />
  );
  const isAddOpen = open ?? mode === 'add';

  const close = () => {
    setMode(null);
    setTitle(group?.title ?? '');
    onOpenChange?.(false);
  };

  const handleAdd = (scope: EditScope) => {
    if (!title.trim()) return;

    addGroup(day, title, scope);
    setTitle('');
    close();
  };

  const handleUpdate = (scope: EditScope) => {
    if (!group || !title.trim()) return;

    updateGroup(day, group.id, title, scope);
    close();
  };

  const handleDelete = (scope: EditScope) => {
    if (!group) return;

    const state = usePlanStore.getState();
    const days =
      scope === 'all'
        ? [...state.template.days, ...Object.values(state.dayOverrides)]
        : [
            state.dayOverrides[String(day)] ?? state.template.days.find((item) => item.day === day),
          ].filter((item) => item !== undefined);
    const fileIds = [
      ...new Set(
        days.flatMap((item) =>
          item.tasks
            .filter((task) => task.groupId === group.id)
            .flatMap((task) => (task.files ?? []).map((file) => file.id)),
        ),
      ),
    ];

    deleteGroup(day, group.id, scope);
    close();
    if (fileIds.length)
      void deleteMaterialFiles(fileIds).catch(() => {
        toast.error('Карточка удалена, но не все файлы удалось удалить из облака.');
      });
  };

  if (onFinishCreation && !group) {
    const items = itemsText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean);
    const invalid = items.length > 50 || items.some((item) => item.length > 100);
    return (
      <>
        {titleField}
        <label className="grid gap-2 text-sm">
          Материалы карточки (по одному на строку)
          <textarea
            rows={4}
            className="rounded-xl border border-white/15 bg-transparent p-3"
            value={itemsText}
            onChange={(event) => setItemsText(event.target.value)}
          />
        </label>
        {invalid && <p role="alert">До 50 материалов, до 100 символов в названии каждого.</p>}
        <CreationPreview
          day={day}
          disabled={!title.trim() || invalid}
          onCancel={onFinishCreation}
          onAdd={() => {
            if (addGroup(day, title, 'day', items)) onFinishCreation();
          }}
        >
          <p>
            {title.trim() || 'Новая карточка'} · 0/{items.length}
          </p>
          {!!items.length && (
            <ul className="list-inside list-disc text-sm text-gray-400">
              {items.map((item, index) => (
                <li key={index}>{item}</li>
              ))}
            </ul>
          )}
        </CreationPreview>
      </>
    );
  }

  if (!group) {
    return (
      <>
        {!hideTrigger && (
          <Button size="sm" variant="outline" icon={<FaPlus />} onClick={() => setMode('add')}>
            Добавить карточку
          </Button>
        )}

        <Modal open={isAddOpen} onClose={close} title="Новая карточка" size="md">
          {titleField}

          <p className="text-sm text-gray-400">Выбери, где будет отображаться карточка.</p>

          <div className="flex flex-col gap-2">
            <Button
              variant="primary"
              fullWidth
              disabled={!title.trim()}
              onClick={() => handleAdd('day')}
            >
              Только день {day}
            </Button>

            {!isPastDay && (
              <Button
                variant="outline"
                fullWidth
                disabled={!title.trim()}
                onClick={() => handleAdd('all')}
              >
                Сегодня → конец года
              </Button>
            )}

            {isPastDay && (
              <p className="text-xs text-gray-500">
                Для прошедшего дня доступно изменение только выбранной даты.
              </p>
            )}

            <Button variant="ghost" fullWidth onClick={close}>
              Отмена
            </Button>
          </div>
        </Modal>
      </>
    );
  }

  return (
    <>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          size="sm"
          variant="ghost"
          ariaLabel={`Редактировать карточку ${group.title}`}
          icon={<FaPen />}
          onClick={() => {
            setTitle(group.title);
            setMode('edit');
          }}
        />

        <IconButton
          size="sm"
          variant="dangerGhost"
          ariaLabel={`Удалить карточку ${group.title}`}
          icon={<FaTrash />}
          onClick={() => setMode('delete')}
        />
      </div>

      <Modal open={mode === 'edit'} onClose={close} title="Редактировать карточку">
        <Input
          label="Новое название"
          value={title}
          onChange={(event) => setTitle(event.target.value)}
          maxLength={40}
          autoFocus
        />

        <p className="text-sm text-gray-400">Где применить изменения?</p>

        <div className="flex flex-col gap-2">
          <Button
            variant="primary"
            fullWidth
            disabled={!title.trim()}
            onClick={() => handleUpdate('day')}
          >
            Только день {day}
          </Button>

          {!isPastDay && (
            <Button
              variant="outline"
              fullWidth
              disabled={!title.trim()}
              onClick={() => handleUpdate('all')}
            >
              Сегодня → конец года
            </Button>
          )}

          {isPastDay && (
            <p className="text-xs text-gray-500">
              Для прошедшего дня доступно изменение только выбранной даты.
            </p>
          )}

          <Button variant="ghost" fullWidth onClick={close}>
            Отмена
          </Button>
        </div>
      </Modal>

      <Modal open={mode === 'delete'} onClose={close} title="Удалить карточку?">
        <p className="text-sm text-gray-300">
          Карточка «{group.title}» и её материалы будут удалены из выбранной области.
        </p>

        <div className="flex flex-col gap-2">
          <Button variant="danger" fullWidth onClick={() => handleDelete('day')}>
            Только день {day}
          </Button>

          {!isPastDay && (
            <Button variant="dangerOutline" fullWidth onClick={() => handleDelete('all')}>
              Сегодня → конец года
            </Button>
          )}

          {isPastDay && (
            <p className="text-xs text-gray-500">
              Массовое удаление недоступно для прошедшего дня.
            </p>
          )}

          <Button variant="ghost" fullWidth onClick={close}>
            Отмена
          </Button>
        </div>
      </Modal>
    </>
  );
}
