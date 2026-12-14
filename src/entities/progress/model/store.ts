import { STORAGE_KEYS } from '@/shared/config';
import { todayISO } from '@/shared/lib';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface ProgressData {
  startDate: string;
  completed: Record<string, string>;
  quantities?: Record<string, number>;
  microBreaks: Record<number, number>;
}

interface ProgressActions {
  toggleTask: (taskId: string) => boolean;
  setQuantity: (taskId: string, value: number, target: number) => void;
  setMicroBreaks: (day: number, count: number) => void;
  clearMicroBreaks: (day: number) => void;
  replaceAll: (data: ProgressData) => void;
  reset: () => void;
}

export type ProgressState = ProgressData & ProgressActions;

export const createInitialProgress = (): ProgressData => ({
  startDate: todayISO(),
  completed: {},
  quantities: {},
  microBreaks: {},
});

export const useProgressStore = create<ProgressState>()(
  persist(
    (set, get) => ({
      ...createInitialProgress(),

      toggleTask: (taskId) => {
        const isDone = Boolean(get().completed[taskId]);

        set((state) => {
          const completed = { ...state.completed };

          if (isDone) {
            delete completed[taskId];
          } else {
            completed[taskId] = new Date().toISOString();
          }

          return { completed };
        });

        return !isDone;
      },

      setQuantity: (taskId, value, target) => {
        if (!Number.isSafeInteger(value) || !Number.isSafeInteger(target) || target < 1) return;
        const count = Math.max(0, Math.min(target, value));
        set((state) => {
          const completed = { ...state.completed };
          if (count === target) completed[taskId] ??= new Date().toISOString();
          else delete completed[taskId];
          return { completed, quantities: { ...state.quantities, [taskId]: count } };
        });
      },
      setMicroBreaks: (day, count) =>
        set((state) => ({
          microBreaks: {
            ...state.microBreaks,
            [day]: Math.max(0, count),
          },
        })),
      clearMicroBreaks: (day) =>
        set((state) => {
          const microBreaks = { ...state.microBreaks };
          delete microBreaks[day];

          return { microBreaks };
        }),

      replaceAll: (data) => set({ ...data, quantities: data.quantities ?? {} }),

      reset: () => set({ ...createInitialProgress() }),
    }),
    {
      name: STORAGE_KEYS.PROGRESS,
      version: 2,
      migrate: () => createInitialProgress(),
      storage: createJSONStorage(() => localStorage),
      partialize: (state): ProgressData => ({
        startDate: state.startDate,
        completed: state.completed,
        quantities: state.quantities,
        microBreaks: state.microBreaks,
      }),
    },
  ),
);
