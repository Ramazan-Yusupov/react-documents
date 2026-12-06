import { STORAGE_KEYS } from '@/shared/config';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

export interface RecentMaterial {
  day: number;
  materialId: string;
  openedAt: string;
}

interface RecentMaterialsState {
  items: RecentMaterial[];
  record: (day: number, materialId: string) => void;
}

export const useRecentMaterials = create<RecentMaterialsState>()(
  persist(
    (set) => ({
      items: [],
      record: (day, materialId) =>
        set((state) => ({
          items: [
            { day, materialId, openedAt: new Date().toISOString() },
            ...state.items.filter((item) => item.day !== day || item.materialId !== materialId),
          ].slice(0, 12),
        })),
    }),
    {
      name: STORAGE_KEYS.RECENT_MATERIALS,
      storage: createJSONStorage(() => localStorage),
      partialize: (state) => ({ items: state.items }),
    },
  ),
);
