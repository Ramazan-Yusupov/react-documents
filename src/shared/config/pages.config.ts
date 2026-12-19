export const PAGES = {
  TODAY: '/',
  CONVERSION: '/conversion',
  TEST_TODAY: '/test-today',
  ADMIN: '/admin',
  SUBSCRIPTIONS: '/subscriptions',
  SETTINGS: '/settings',
  DOCUMENTATION: '/docs',
  PROFILE: '/profile',
  MATERIAL: (day: number, materialId: string) =>
    `/day/${day}/material/${encodeURIComponent(materialId)}`,
} as const;
