export const PAGES = {
  TODAY: '/',
  CONVERSION: '/conversion',
  ADMIN: '/admin',
  SETTINGS: '/settings',
  PROFILE: '/profile',
  MATERIAL: (day: number, materialId: string) =>
    `/day/${day}/material/${encodeURIComponent(materialId)}`,
} as const;
