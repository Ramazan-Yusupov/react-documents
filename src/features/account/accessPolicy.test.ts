import { describe, expect, it } from 'vitest';
import { canUseAdminArea, canUseFeature } from './accessPolicy';
import type { UserRole } from './useUserRole';

describe('матрица доступа ролей', () => {
  it.each<[UserRole, boolean, boolean]>([
    ['user', false, false],
    ['user', true, true],
    ['admin', false, false],
    ['admin', true, true],
    ['superadmin', false, true],
    ['superadmin', true, true],
  ])('персональный доступ для %s при выдаче %s: %s', (role, granted, expected) => {
    expect(canUseFeature(role, granted)).toBe(expected);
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
