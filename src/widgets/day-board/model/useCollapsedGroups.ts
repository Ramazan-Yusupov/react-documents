import { STORAGE_KEYS } from '@/shared/config';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

const collapseKey = (day: number, groupId: string) => `${day}:${groupId}`;

interface CollapsedGroupsState {
  collapsed: Record<string, true>;
  toggle: (day: number, groupId: string) => void;
  setCollapsed: (day: number, groupId: string, value: boolean) => void;
  setForDay: (day: number, groupIds: string[], value: boolean) => void;
}

export const useCollapsedGroups = create<CollapsedGroupsState>()(
  persist(
    (set) => ({
      collapsed: {},
      toggle: (day, groupId) =>
        set((state) => {
          const collapsed = { ...state.collapsed };
          const key = collapseKey(day, groupId);
          if (collapsed[key]) delete collapsed[key];
          else collapsed[key] = true;
          return { collapsed };
        }),
      setCollapsed: (day, groupId, value) =>
        set((state) => {
          const collapsed = { ...state.collapsed };
          const key = collapseKey(day, groupId);
          if (value) collapsed[key] = true;
          else delete collapsed[key];
          return { collapsed };
        }),
      setForDay: (day, groupIds, value) =>
        set((state) => {
          const collapsed = { ...state.collapsed };
          for (const groupId of groupIds) {
            const key = collapseKey(day, groupId);
            if (value) collapsed[key] = true;
            else delete collapsed[key];
          }
          return { collapsed };
        }),
    }),
    {
      name: STORAGE_KEYS.COLLAPSED_GROUPS,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ collapsed: state.collapsed }),
    },
  ),
);

export function isGroupCollapsed(collapsed: Record<string, true>, day: number, groupId: string) {
  return Boolean(collapsed[collapseKey(day, groupId)]);
}
