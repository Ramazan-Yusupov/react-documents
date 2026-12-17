import type { UserRole } from './useUserRole';

/** Серверная конвертация доступна только административным ролям. */
export function canUseConversion(
  role: UserRole,
): role is Extract<UserRole, 'admin' | 'superadmin'> {
  return role === 'admin' || role === 'superadmin';
}

/** Закрытые административные разделы дополнительно требуют персональной активации. */
export function canUseAdminArea(
  role: UserRole,
  isActivated: boolean,
): role is Extract<UserRole, 'admin' | 'superadmin'> {
  return canUseConversion(role) && isActivated;
}
