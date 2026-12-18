export { snapshot, restore, validateBackup } from './model';
export type { BackupRestoreMode, BackupSelection, BackupSummary, InspectedBackup } from './archive';
export {
  deleteCloudBackup,
  downloadCloudBackup,
  listCloudBackups,
  uploadCloudBackup,
} from './cloudBackups';
export type { CloudBackup } from './cloudBackups';

export async function createFullBackup(
  ...args: Parameters<typeof import('./archive').createFullBackup>
) {
  const module = await import('./archive');
  return module.createFullBackup(...args);
}

export async function createPeriodBackup(
  ...args: Parameters<typeof import('./archive').createPeriodBackup>
) {
  const module = await import('./archive');
  return module.createPeriodBackup(...args);
}

export async function inspectFullBackup(
  ...args: Parameters<typeof import('./archive').inspectFullBackup>
) {
  const module = await import('./archive');
  return module.inspectFullBackup(...args);
}

export async function restoreFullBackup(
  ...args: Parameters<typeof import('./archive').restoreFullBackup>
) {
  const module = await import('./archive');
  return module.restoreFullBackup(...args);
}
