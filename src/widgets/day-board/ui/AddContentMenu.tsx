import { useState } from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { FaPlus, FaXmark } from 'react-icons/fa6';
import {
  planWidgetTitles,
  getTodayPlanDay,
  type EditScope,
  type PlanDay,
  type PlanWidgetType,
  usePlanStore,
} from '@/entities/plan';
import { Button, IconButton, Select } from '@/shared/ui';
import { GroupEditor, TaskEditor } from '@/features/edit-plan-items';

interface AddContentMenuProps {
  day: number;
  planDay: PlanDay;
  onAddWidget: (type: PlanWidgetType, scope: EditScope) => void;
}

export function AddContentMenu({ day, planDay, onAddWidget }: AddContentMenuProps) {
  const isPastDay = usePlanStore((state) => day < getTodayPlanDay(state));
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState('Материал');
  const [widget, setWidget] = useState<PlanWidgetType>('day-notes');
  const [groupId, setGroupId] = useState('');
  const [editor, setEditor] = useState<'task' | 'group' | null>(null);

  function changeOpen(value: boolean) {
    if (value) {
      setKind('Материал');
      setWidget('day-notes');
      setGroupId('');
    }
    setOpen(value);
  }

  function addWidget(scope: EditScope) {
    onAddWidget(widget, scope);
    setOpen(false);
  }

  return (
    <>
      <Dialog.Root open={open} onOpenChange={changeOpen}>
        <Dialog.Trigger asChild>
          <Button
            size="md"
            variant="outline"
            icon={<FaPlus />}
            fullWidth
            aria-label="Добавить карточку, заметку или материал"
          >
            <span>
              Добавить<span className="hidden sm:inline"> карточку, заметку или материал</span>
            </span>
          </Button>
        </Dialog.Trigger>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm" />
          <Dialog.Content
            aria-describedby={undefined}
            onCloseAutoFocus={(event) => {
              if (editor) event.preventDefault();
            }}
            className="fixed inset-x-0 bottom-0 z-50 mx-auto flex max-h-[90dvh] w-full max-w-md flex-col gap-4 overflow-y-auto rounded-t-2xl border border-white/10 bg-neutral-900 p-4 pb-[max(1rem,env(safe-area-inset-bottom))] text-white sm:inset-x-auto sm:bottom-auto sm:left-1/2 sm:top-1/2 sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-2xl"
          >
            <div className="flex items-center justify-between">
              <Dialog.Title className="text-lg font-medium">Что добавить?</Dialog.Title>
              <Dialog.Close asChild>
                <IconButton size="sm" variant="ghost" ariaLabel="Закрыть" icon={<FaXmark />} />
              </Dialog.Close>
            </div>
            <div role="group" aria-label="Тип содержимого" className="grid grid-cols-3 gap-1">
              {['Материал', 'Карточка', 'Заметка'].map((item) => (
                <Button
                  key={item}
                  size="sm"
                  aria-pressed={kind === item}
                  variant={kind === item ? 'primary' : 'outline'}
                  onClick={() => setKind(item)}
                >
                  {item}
                </Button>
              ))}
            </div>
            {kind === 'Заметка' ? (
              <>
                <div role="group" aria-label="Выбери виджет" className="grid gap-2">
                  {(Object.keys(planWidgetTitles) as PlanWidgetType[]).map((type) => (
                    <Button
                      key={type}
                      variant={widget === type ? 'primary' : 'outline'}
                      aria-pressed={widget === type}
                      onClick={() => setWidget(type)}
                    >
                      {planWidgetTitles[type]}
                    </Button>
                  ))}
                </div>
                <fieldset className="grid gap-2">
                  <legend className="mb-2 text-sm text-gray-300">Где добавить виджет?</legend>
                  <Button onClick={() => addWidget('day')}>Только день {day}</Button>
                  {!isPastDay && (
                    <Button variant="outline" onClick={() => addWidget('all')}>
                      Сегодня → конец года
                    </Button>
                  )}
                  {isPastDay && (
                    <p className="text-xs text-gray-500">
                      Для прошедшего дня виджет добавляется только на выбранную дату.
                    </p>
                  )}
                </fieldset>
              </>
            ) : (
              <>
                {kind === 'Материал' && (
                  <Select
                    label="Куда добавить материал"
                    value={groupId}
                    onChange={(e) => setGroupId(e.target.value)}
                    options={[
                      { value: '', label: 'Отдельный материал' },
                      ...planDay.groups.map((group) => ({ value: group.id, label: group.title })),
                    ]}
                  />
                )}
                <Button
                  variant="primary"
                  onClick={() => {
                    setOpen(false);
                    setEditor(kind === 'Материал' ? 'task' : 'group');
                  }}
                >
                  {kind === 'Материал' ? 'Создать материал' : 'Создать карточку'}
                </Button>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
      <GroupEditor
        day={day}
        open={editor === 'group'}
        onOpenChange={(value) => setEditor(value ? 'group' : null)}
        hideTrigger
      />
      <TaskEditor
        day={day}
        groupId={groupId || undefined}
        open={editor === 'task'}
        onOpenChange={(value) => setEditor(value ? 'task' : null)}
        hideTrigger
      />
    </>
  );
}
