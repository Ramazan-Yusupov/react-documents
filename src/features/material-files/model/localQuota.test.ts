import { describe, expect, it } from 'vitest';

import type { MaterialFile, UserPlanData } from '@/entities/plan';
import { calculateMaterialFileUsage } from './localQuota';

const firstFile: MaterialFile = {
  id: 'file-1',
  name: 'first.pdf',
  type: 'application/pdf',
  size: 1024,
  createdAt: '2026-12-07T00:00:00.000Z',
};

function createPlan(): UserPlanData {
  const day = {
    day: 1,
    groups: [],
    widgets: [],
    tasks: [
      {
        id: 'material-1',
        title: 'Документы',
        durationMin: 0,
        xp: 0,
        required: false,
        groupId: null,
        files: [firstFile],
      },
    ],
  };
  return {
    schemaVersion: 5,
    template: { id: 'plan', title: 'План', description: '', days: [day] },
    dayOverrides: { '1': day },
  };
}

describe('calculateMaterialFileUsage', () => {
  it('не считает один файл повторно в шаблоне и переопределении дня', () => {
    expect(calculateMaterialFileUsage(createPlan())).toBe(1024);
  });

  it('учитывает ещё не сохранённые файлы редактора', () => {
    const pending = { ...firstFile, id: 'file-2', size: 2048 };
    expect(calculateMaterialFileUsage(createPlan(), [pending])).toBe(3072);
  });

  it('не удваивает файл редактора, который уже входит в план', () => {
    expect(calculateMaterialFileUsage(createPlan(), [firstFile])).toBe(1024);
  });
});
