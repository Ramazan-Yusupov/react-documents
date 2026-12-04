import { useState } from 'react';

import { usePlanStore } from '@/entities/plan';
import type { EditScope, PlanTask } from '@/entities/plan';
import { Button, IconButton, Input, Modal } from '@/shared/ui';
import { FaPen, FaPlus, FaTrash } from 'react-icons/fa6';

import { CreationPreview } from './CreationPreview';

type EditorMode = 'add' | 'edit' | 'delete' | null;

interface TaskEditorProps {
  onFinishCreation?: () => void;
  day: number;
  groupId?: string;
  task?: PlanTask;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  hideTrigger?: boolean;
}

export function TaskEditor({ onFinishCreation, day, groupId, task, open, onOpenChange, hideTrigger = false }: TaskEditorProps) {
  const addTask = usePlanStore((state) => state.addTask);
  const addTaskToAllDaysWithGroup = usePlanStore((state) => state.addTaskToAllDaysWithGroup);
  const updateTask = usePlanStore((state) => state.updateTask);
  const deleteTask = usePlanStore((state) => state.deleteTask);
  const currentDay = usePlanStore(
    (state) => state.dayOverrides[String(day)] ?? state.template.days.find((item) => item.day === day),
  );

  const [mode, setMode] = useState<EditorMode>(null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [error, setError] = useState('');
  const taskGroupId = groupId ?? null;
  const materialCount = currentDay?.tasks.filter((item) => item.groupId === taskGroupId).length ?? 0;
  const isLimitReached = groupId !== undefined && materialCount >= 10;
  const isAddOpen = open ?? mode === 'add';

  function close() {
    setMode(null);
    setTitle(task?.title ?? '');
    setError('');
    onOpenChange?.(false);
  }

  function getTitle() {
    const value = title.trim();
    if (!value) setError('Введите название материала.');
    return value;
  }

  function handleAdd(scope: EditScope) {
    const value = getTitle();
    if (!value) return;
    const input = { title: value };
    const result = scope === 'all' && groupId
      ? addTaskToAllDaysWithGroup(day, groupId, input)
      : addTask(day, taskGroupId, input, scope);
    if (!result) {
      setError('Не удалось добавить материал. Проверьте лимит элементов в карточке.');
      return;
    }
    close();
    onFinishCreation?.();
  }

  function handleUpdate(scope: EditScope) {
    const value = getTitle();
    if (!task || !value) return;
    updateTask(day, task.id, { title: value }, scope);
    close();
  }

  function handleDelete(scope: EditScope) {
    if (!task) return;
    deleteTask(day, task.id, scope);
    close();
  }

  const titleField = <Input label="Название материала" placeholder="Например, Документы по участку №12"
    value={title} onChange={(event) => { setTitle(event.target.value); setError(''); }} maxLength={120} autoFocus />;
  const errorMessage = error ? <p role="alert" className="text-sm text-red-400">{error}</p> : null;

  if (onFinishCreation && !task) return <>
    {titleField}{errorMessage}
    <CreationPreview day={day} onAdd={() => handleAdd('day')} onCancel={onFinishCreation}
      disabled={!title.trim() || isLimitReached}>
      <p>{title.trim() || 'Новый материал'}</p>
      <p className="text-sm text-gray-400">Файлы можно будет прикрепить на следующем этапе.</p>
    </CreationPreview>
  </>;

  if (!task) return <>
    {!hideTrigger && <Button size="sm" variant={groupId ? 'ghost' : 'outline'} icon={<FaPlus />}
      disabled={isLimitReached} onClick={() => setMode('add')}>
      {groupId ? (isLimitReached ? 'Лимит материалов достигнут' : `Добавить материал (${materialCount}/10)`) : 'Добавить отдельный материал'}
    </Button>}
    <Modal open={isAddOpen} onClose={close} title="Новый материал" size="md">
      {titleField}{errorMessage}
      <p className="text-sm text-gray-400">Где создать материал?</p>
      <div className="flex flex-col gap-2">
        <Button variant="primary" fullWidth disabled={!title.trim()} onClick={() => handleAdd('day')}>Только день {day}</Button>
        <Button variant="outline" fullWidth disabled={!title.trim()} onClick={() => handleAdd('all')}>Во всех днях</Button>
        <Button variant="ghost" fullWidth onClick={close}>Отмена</Button>
      </div>
    </Modal>
  </>;

  return <>
    <div className="flex shrink-0 items-center gap-1">
      <IconButton size="sm" variant="ghost" ariaLabel={`Редактировать материал ${task.title}`} icon={<FaPen />}
        onClick={() => { setTitle(task.title); setMode('edit'); }} />
      <IconButton size="sm" variant="dangerGhost" ariaLabel={`Удалить материал ${task.title}`} icon={<FaTrash />}
        onClick={() => setMode('delete')} />
    </div>
    <Modal open={mode === 'edit'} onClose={close} title="Редактировать материал" size="md">
      {titleField}{errorMessage}
      <p className="text-sm text-gray-400">Где применить изменения?</p>
      <div className="flex flex-col gap-2">
        <Button variant="primary" fullWidth disabled={!title.trim()} onClick={() => handleUpdate('day')}>Только день {day}</Button>
        <Button variant="outline" fullWidth disabled={!title.trim()} onClick={() => handleUpdate('all')}>Во всех днях</Button>
        <Button variant="ghost" fullWidth onClick={close}>Отмена</Button>
      </div>
    </Modal>
    <Modal open={mode === 'delete'} onClose={close} title="Удалить материал?">
      <p className="text-sm text-gray-300">Материал «{task.title}» будет удалён из выбранной области.</p>
      <div className="flex flex-col gap-2">
        <Button variant="danger" fullWidth onClick={() => handleDelete('day')}>Только день {day}</Button>
        <Button variant="dangerOutline" fullWidth onClick={() => handleDelete('all')}>Во всех днях</Button>
        <Button variant="ghost" fullWidth onClick={close}>Отмена</Button>
      </div>
    </Modal>
  </>;
}
