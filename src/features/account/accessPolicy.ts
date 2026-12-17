import type { UserRole } from './useUserRole';

/** SUPERADMIN имеет все возможности, остальным доступ выдаётся персонально. */
export function canUseFeature(role: UserRole, granted: boolean) {
  return role === 'superadmin' || granted;
}

/** Закрытые административные разделы дополнительно требуют персональной активации. */
export function canUseAdminArea(
  role: UserRole,
  isActivated: boolean,
): role is Extract<UserRole, 'admin' | 'superadmin'> {
  return (role === 'admin' || role === 'superadmin') && isActivated;
}
