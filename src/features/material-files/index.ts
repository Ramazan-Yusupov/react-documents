export { MaterialFilePicker } from './ui/MaterialFilePicker';
export { FileTypeIcon } from './ui/FileTypeIcon';
export { getFileKind } from './model/fileKind';
export {
  convertFileForPreview,
  isBrowserPresentationFile,
  isDocxFile,
  isLegacyDocFile,
  isMarkdownFile,
  isSpreadsheetFile,
} from './model/previewConverters';
export type { ConvertedFilePreview } from './model/previewConverters';
export { readMaterialFile, saveMaterialBlob, saveMaterialFile } from './model/storage';
export {
  ensureLocalMaterialFilesIndexed,
  indexMaterialFileText,
  searchMaterialFileText,
} from './model/textExtraction';
export type { FileIndexingProgress, FileTextSearchMatch } from './model/textExtraction';
export {
  deleteMaterialFiles,
  recoverMaterialFile,
  syncMaterialFiles,
  syncPlanMaterialFiles,
} from './model/cloudStorage';
export { ConvertedPreview } from './ui/ConvertedPreview';
export const loadPresentationPreview = () =>
  import('./ui/PresentationPreview').then((module) => ({
    default: module.PresentationPreview,
  }));
export const loadArchivePreview = () =>
  import('./ui/ArchivePreview').then((module) => ({ default: module.ArchivePreview }));
export const loadTiffPreview = () =>
  import('./ui/TiffPreview').then((module) => ({ default: module.TiffPreview }));
