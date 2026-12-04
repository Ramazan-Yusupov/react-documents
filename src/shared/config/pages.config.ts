export const PAGES = {
  TODAY: '/',
  PROGRESS: '/progress',
  SETTINGS: '/settings',
  PROFILE: '/profile',
  MATERIAL: (day: number, materialId: string) => `/day/${day}/material/${encodeURIComponent(materialId)}`,
} as const;
