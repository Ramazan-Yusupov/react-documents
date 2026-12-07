import type { PlanSetState, PlanGetState } from './planStore.types';
import { ensureCalendarPlan } from './planStore.helpers';

export function createPlanDayActions(set: PlanSetState, _get: PlanGetState) {
  return {
    ensureCalendar: (activityStartDate: string) => {
      set((state) => ensureCalendarPlan(state, activityStartDate));
    },

    updatePlanInfo: (title: string, description: string) => {
      const normalizedTitle = title.trim();
      if (!normalizedTitle) return;

      set((state) => ({
        template: {
          ...state.template,
          title: normalizedTitle,
          description: description.trim(),
        },
      }));
    },
  };
}
