export const PAGES = {
  TODAY: '/',
  PROGRESS: '/progress',
  CONVERSION: '/conversion',
  SETTINGS: '/settings',
  PROFILE: '/profile',
  MATERIAL: (day: number, materialId: string) =>
    `/day/${day}/material/${encodeURIComponent(materialId)}`,
} as const;
