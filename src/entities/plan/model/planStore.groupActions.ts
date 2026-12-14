import type { PlanDay, PlanGroup } from './planSchema';
import type { EditScope, PlanSetState, PlanGetState } from './planStore.types';
import {
  appendContentOrder,
  createId,
  createTask,
  getEndOfCurrentYearPlanDay,
  getTodayPlanDay,
  MAX_TASKS_PER_GROUP,
  updateAllDays,
  updateOneDay,
} from './planStore.helpers';

export function createPlanGroupActions(set: PlanSetState, _get: PlanGetState) {
  return {
    addGroup: (day: number, title: string, scope: EditScope, taskTitles: string[] = []): string => {
      const normalizedTitle = title.trim();
      if (
        !normalizedTitle ||
        taskTitles.length > MAX_TASKS_PER_GROUP ||
        taskTitles.some((t) => !t.trim() || t.trim().length > 100)
      )
        return '';

      const group: PlanGroup = { id: createId(), title: normalizedTitle, checklist: true };
      const items = taskTitles.map((title) => ({ originId: createId(), title }));
      const updater = (currentDay: PlanDay): PlanDay => ({
        ...currentDay,
        groups: [...currentDay.groups, group],
        tasks: [
          ...currentDay.tasks,
          ...items.map((item) => createTask(item.originId, currentDay.day, group.id, item)),
        ],
        contentOrder: appendContentOrder(currentDay, { type: 'group', id: group.id }),
      });

      set((state) =>
        scope === 'all'
          ? updateAllDays(state, updater, getTodayPlanDay(state), getEndOfCurrentYearPlanDay(state))
          : updateOneDay(state, day, updater),
      );

      return group.id;
    },

    updateGroup: (day: number, groupId: string, title: string, scope: EditScope) => {
      const normalizedTitle = title.trim();
      if (!normalizedTitle) return;

      const updater = (currentDay: PlanDay): PlanDay => ({
        ...currentDay,
        groups: currentDay.groups.map((group) =>
          group.id === groupId ? { ...group, title: normalizedTitle, checklist: true } : group,
        ),
      });

      set((state) =>
        scope === 'all'
          ? updateAllDays(state, updater, getTodayPlanDay(state), getEndOfCurrentYearPlanDay(state))
          : updateOneDay(state, day, updater),
      );
    },

    deleteGroup: (day: number, groupId: string, scope: EditScope) => {
      const updater = (currentDay: PlanDay): PlanDay => ({
        ...currentDay,
        groups: currentDay.groups.filter((group) => group.id !== groupId),
        tasks: currentDay.tasks.filter((task) => task.groupId !== groupId),
        contentOrder: (currentDay.contentOrder ?? []).filter(
          (item) => !(item.type === 'group' && item.id === groupId),
        ),
      });

      set((state) =>
        scope === 'all'
          ? updateAllDays(state, updater, getTodayPlanDay(state), getEndOfCurrentYearPlanDay(state))
          : updateOneDay(state, day, updater),
      );
    },
  };
}
