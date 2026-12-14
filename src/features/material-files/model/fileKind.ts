import type { MaterialFile } from '@/entities/plan';

export type FileKind =
  | 'pdf'
  | 'image'
  | 'word'
  | 'spreadsheet'
  | 'presentation'
  | 'text'
  | 'archive'
  | 'audio'
  | 'video'
  | 'code'
  | 'unknown';

export function getFileKind(file: Pick<MaterialFile, 'name' | 'type'>): FileKind {
  const type = file.type.toLowerCase();
  const extension = file.name.split('.').pop()?.toLowerCase() ?? '';

  if (type === 'application/pdf' || extension === 'pdf') return 'pdf';
  if (
    type.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'svg', 'tif', 'tiff'].includes(extension)
  )
    return 'image';
  if (
    type.includes('word') ||
    type.includes('wordprocessingml') ||
    ['doc', 'docx', 'odt', 'rtf'].includes(extension)
  )
    return 'word';
  if (
    type.includes('excel') ||
    type.includes('spreadsheet') ||
    ['xls', 'xlsx', 'ods'].includes(extension)
  )
    return 'spreadsheet';
  if (type === 'text/csv' || extension === 'csv') return 'spreadsheet';
  if (
    type.includes('powerpoint') ||
    type.includes('presentation') ||
    ['ppt', 'pptx', 'odp'].includes(extension)
  )
    return 'presentation';
  if (type.startsWith('audio/') || ['mp3', 'wav', 'ogg', 'm4a', 'flac'].includes(extension))
    return 'audio';
  if (type.startsWith('video/') || ['mp4', 'webm', 'avi', 'mov', 'mkv'].includes(extension))
    return 'video';
  if (
    type.includes('zip') ||
    type.includes('rar') ||
    ['zip', 'rar', '7z', 'tar', 'gz'].includes(extension)
  )
    return 'archive';
  if (
    ['json', 'xml', 'html', 'css', 'js', 'jsx', 'ts', 'tsx', 'yaml', 'yml'].includes(extension) ||
    ['application/json', 'application/xml'].includes(type)
  )
    return 'code';
  if (type.startsWith('text/') || ['txt', 'md', 'log'].includes(extension)) return 'text';
  return 'unknown';
}
