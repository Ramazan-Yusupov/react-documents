import { useState } from 'react';

import { usePlanStore } from '@/entities/plan';
import type { MaterialFile, PlanTask } from '@/entities/plan';
import {
  deleteMaterialFiles,
  MaterialFilePicker,
  syncMaterialFiles,
} from '@/features/material-files';
import { Button, IconButton, Input, Modal, toast } from '@/shared/ui';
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

export function TaskEditor({
  onFinishCreation,
  day,
  groupId,
  task,
  open,
  onOpenChange,
  hideTrigger = false,
}: TaskEditorProps) {
  const addTask = usePlanStore((state) => state.addTask);
  const updateTask = usePlanStore((state) => state.updateTask);
  const deleteTask = usePlanStore((state) => state.deleteTask);
  const currentDay = usePlanStore(
    (state) =>
      state.dayOverrides[String(day)] ?? state.template.days.find((item) => item.day === day),
  );

  const [mode, setMode] = useState<EditorMode>(null);
  const [title, setTitle] = useState(task?.title ?? '');
  const [files, setFiles] = useState<MaterialFile[]>(task?.files ?? []);
  const [error, setError] = useState('');
  const taskGroupId = groupId ?? null;
  const materialCount =
    currentDay?.tasks.filter((item) => item.groupId === taskGroupId).length ?? 0;
  const isLimitReached = groupId !== undefined && materialCount >= 50;
  const isAddOpen = open ?? mode === 'add';

  function close() {
    setMode(null);
    setTitle(task?.title ?? '');
    setFiles(task?.files ?? []);
    setError('');
    onOpenChange?.(false);
  }

  function getTitle() {
    const value = title.trim();
    if (!value) setError('Введите название материала.');
    return value;
  }

  function handleAdd() {
    const value = getTitle();
    if (!value) return;
    const input = { title: value, files };
    const result = addTask(day, taskGroupId, input, 'day');
    if (!result) {
      setError('Не удалось добавить материал. Проверьте лимит элементов в карточке.');
      return;
    }
    close();
    onFinishCreation?.();
    void syncFiles(result, files);
  }

  function handleUpdate() {
    const value = getTitle();
    if (!task || !value) return;
    const removedFileIds = (task.files ?? [])
      .filter((existing) => !files.some((file) => file.id === existing.id))
      .map((file) => file.id);
    updateTask(day, task.id, { title: value, files }, 'day');
    close();
    void syncFiles(task.id, files, removedFileIds);
  }

  function handleDelete() {
    if (!task) return;
    const fileIds = (task.files ?? []).map((file) => file.id);
    deleteTask(day, task.id, 'day');
    close();
    if (fileIds.length)
      void deleteMaterialFiles(fileIds).catch(() => {
        toast.error('Материал удалён, но не все файлы удалось удалить из облака.');
      });
  }

  async function syncFiles(
    materialId: string,
    nextFiles: MaterialFile[],
    removedFileIds: string[] = [],
  ) {
    try {
      await syncMaterialFiles(day, materialId, nextFiles);
      if (removedFileIds.length) await deleteMaterialFiles(removedFileIds);
    } catch {
      toast.error('Материал сохранён локально, но синхронизация файлов с облаком не завершена.');
    }
  }

  const titleField = (
    <Input
      label="Название материала"
      placeholder="Например, Документы по участку №12"
      value={title}
      onChange={(event) => {
        setTitle(event.target.value);
        setError('');
      }}
      maxLength={120}
      autoFocus
    />
  );
  const errorMessage = error ? (
    <p role="alert" className="text-sm text-red-400">
      {error}
    </p>
  ) : null;
  const filePicker = <MaterialFilePicker files={files} onChange={setFiles} />;

  if (onFinishCreation && !task)
    return (
      <>
        {titleField}
        {filePicker}
        {errorMessage}
        <CreationPreview
          day={day}
          onAdd={handleAdd}
          onCancel={onFinishCreation}
          disabled={!title.trim() || isLimitReached}
        >
          <p>{title.trim() || 'Новый материал'}</p>
          <p className="text-sm text-gray-400">Прикреплено файлов: {files.length}</p>
        </CreationPreview>
      </>
    );

  if (!task)
    return (
      <>
        {!hideTrigger && (
          <Button
            size="sm"
            variant={groupId ? 'ghost' : 'outline'}
            icon={<FaPlus />}
            disabled={isLimitReached}
            onClick={() => setMode('add')}
          >
            {groupId
              ? isLimitReached
                ? 'Лимит материалов достигнут'
                : `Добавить материал (${materialCount}/50)`
              : 'Добавить отдельный материал'}
          </Button>
        )}
        <Modal
          open={isAddOpen}
          onClose={close}
          title="Новый материал"
          size="md"
          bodyClassName="overflow-hidden"
          footer={
            <div className="flex w-full flex-col gap-2">
              <Button variant="primary" fullWidth disabled={!title.trim()} onClick={handleAdd}>
                Создать материал
              </Button>
              <Button variant="ghost" fullWidth onClick={close}>
                Отмена
              </Button>
            </div>
          }
        >
          {titleField}
          {filePicker}
          {errorMessage}
        </Modal>
      </>
    );

  return (
    <>
      <div className="flex shrink-0 items-center gap-1">
        <IconButton
          size="sm"
          variant="ghost"
          ariaLabel={`Редактировать материал ${task.title}`}
          icon={<FaPen />}
          onClick={() => {
            setTitle(task.title);
            setFiles(task.files ?? []);
            setMode('edit');
          }}
        />
        <IconButton
          size="sm"
          variant="dangerGhost"
          ariaLabel={`Удалить материал ${task.title}`}
          icon={<FaTrash />}
          onClick={() => setMode('delete')}
        />
      </div>
      <Modal
        open={mode === 'edit'}
        onClose={close}
        title="Редактировать материал"
        size="md"
        bodyClassName="overflow-hidden"
        footer={
          <div className="flex w-full flex-col gap-2">
            <Button variant="primary" fullWidth disabled={!title.trim()} onClick={handleUpdate}>
              Сохранить изменения
            </Button>
            <Button variant="ghost" fullWidth onClick={close}>
              Отмена
            </Button>
          </div>
        }
      >
        {titleField}
        {filePicker}
        {errorMessage}
      </Modal>
      <Modal open={mode === 'delete'} onClose={close} title="Удалить материал?">
        <p className="text-sm text-gray-300">
          Материал «{task.title}» будет удалён из дня {day}.
        </p>
        <div className="flex flex-col gap-2">
          <Button variant="danger" fullWidth onClick={handleDelete}>
            Удалить материал
          </Button>
          <Button variant="ghost" fullWidth onClick={close}>
            Отмена
          </Button>
        </div>
      </Modal>
    </>
  );
}
