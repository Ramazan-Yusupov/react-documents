import type { MaterialFile, UserPlanData } from '@/entities/plan';

export const GUEST_MAX_FILES_PER_MATERIAL = 20;
export const GUEST_MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
export const GUEST_STORAGE_LIMIT_BYTES = 200 * 1024 * 1024;

export const ACCOUNT_MAX_FILES_PER_MATERIAL = 50;
export const ACCOUNT_MAX_FILE_SIZE_BYTES = 50 * 1024 * 1024;

export function calculateMaterialFileUsage(
  plan: Pick<UserPlanData, 'template' | 'dayOverrides'>,
  pendingFiles: MaterialFile[] = [],
) {
  const sizes = new Map<string, number>();
  const days = [...plan.template.days, ...Object.values(plan.dayOverrides)];

  for (const day of days) {
    for (const material of day.tasks) {
      for (const file of material.files ?? []) {
        sizes.set(file.id, Math.max(sizes.get(file.id) ?? 0, file.size));
      }
    }
  }

  for (const file of pendingFiles) {
    sizes.set(file.id, Math.max(sizes.get(file.id) ?? 0, file.size));
  }

  return [...sizes.values()].reduce((total, size) => total + size, 0);
}
