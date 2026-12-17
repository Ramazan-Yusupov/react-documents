import { describe, expect, it } from 'vitest';
import { canUseAdminArea, canUseConversion } from './accessPolicy';
import type { UserRole } from './useUserRole';

describe('матрица доступа ролей', () => {
  it.each<[UserRole, boolean]>([
    ['user', false],
    ['admin', true],
    ['superadmin', true],
  ])('доступ к конвертации для %s: %s', (role, expected) => {
    expect(canUseConversion(role)).toBe(expected);
  });

  it.each<[UserRole, boolean, boolean]>([
    ['user', false, false],
    ['user', true, false],
    ['admin', false, false],
    ['admin', true, true],
    ['superadmin', false, false],
    ['superadmin', true, true],
  ])('доступ к закрытым разделам для %s при активации %s: %s', (role, active, expected) => {
    expect(canUseAdminArea(role, active)).toBe(expected);
  });
});
