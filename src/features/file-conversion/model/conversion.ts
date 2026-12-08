export type ConversionMode = 'local' | 'server';
export type ConversionStatus = 'success' | 'processing' | 'server-required' | 'error';

export interface OutputFormat {
  value: string;
  label: string;
  mode: ConversionMode;
}

export interface ConversionHistoryItem {
  id: string;
  inputName: string;
  inputFormat: string;
  outputFormat: string;
  inputSize: number;
  outputSize?: number;
  status: ConversionStatus;
  createdAt: string;
  message?: string;
  cloudId?: string;
  outputUrl?: string;
  provider?: 'cloudconvert' | 'zamzar';
}

const IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'svg']);
const SHEET_EXTENSIONS = new Set(['xlsx', 'xls', 'xlsb', 'xlsm', 'ods', 'csv']);
const TEXT_EXTENSIONS = new Set([
  'txt',
  'md',
  'markdown',
  'json',
  'xml',
  'html',
  'htm',
  'css',
  'js',
  'jsx',
  'ts',
  'tsx',
  'yaml',
  'yml',
  'log',
  'sql',
]);

const SERVER_OUTPUTS: OutputFormat[] = [
  { value: 'pdf', label: 'PDF · сервер', mode: 'server' },
  { value: 'docx', label: 'DOCX · OCR/сервер', mode: 'server' },
  { value: 'xlsx', label: 'XLSX · OCR/сервер', mode: 'server' },
  { value: 'png', label: 'PNG · сервер', mode: 'server' },
  { value: 'jpg', label: 'JPG · сервер', mode: 'server' },
  { value: 'mp3', label: 'MP3 · сервер', mode: 'server' },
  { value: 'mp4', label: 'MP4 · сервер', mode: 'server' },
  { value: 'zip', label: 'ZIP · сервер', mode: 'server' },
];

export function getFileExtension(name: string) {
  return name.split('.').pop()?.toLowerCase() || 'файл';
}

export function getOutputFormats(fileName: string): OutputFormat[] {
  const extension = getFileExtension(fileName);
  if (IMAGE_EXTENSIONS.has(extension)) {
    return [
      { value: 'png', label: 'PNG', mode: 'local' as const },
      { value: 'jpg', label: 'JPG', mode: 'local' as const },
      { value: 'webp', label: 'WEBP', mode: 'local' as const },
      ...SERVER_OUTPUTS.filter((item) => ['pdf', 'docx'].includes(item.value)),
    ].filter((item) => item.value !== extension && !(extension === 'jpeg' && item.value === 'jpg'));
  }
  if (SHEET_EXTENSIONS.has(extension)) {
    return [
      { value: 'xlsx', label: 'XLSX', mode: 'local' as const },
      { value: 'csv', label: 'CSV', mode: 'local' as const },
      { value: 'ods', label: 'ODS', mode: 'local' as const },
      { value: 'pdf', label: 'PDF · сервер', mode: 'server' as const },
    ].filter((item) => item.value !== extension);
  }
  if (TEXT_EXTENSIONS.has(extension)) {
    return [
      { value: 'txt', label: 'TXT', mode: 'local' as const },
      { value: 'html', label: 'HTML', mode: 'local' as const },
      { value: 'md', label: 'Markdown', mode: 'local' as const },
      ...SERVER_OUTPUTS.filter((item) => ['pdf', 'docx'].includes(item.value)),
    ].filter(
      (item) => item.value !== extension && !(extension === 'markdown' && item.value === 'md'),
    );
  }
  return SERVER_OUTPUTS.filter((item) => item.value !== extension);
}

function replaceExtension(name: string, extension: string) {
  const base = name.includes('.') ? name.slice(0, name.lastIndexOf('.')) : name;
  return `${base}.${extension}`;
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = name;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function convertImage(file: File, output: string) {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.naturalWidth;
    canvas.height = image.naturalHeight;
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Браузер не смог подготовить изображение.');
    if (output === 'jpg') {
      context.fillStyle = '#ffffff';
      context.fillRect(0, 0, canvas.width, canvas.height);
    }
    context.drawImage(image, 0, 0);
    const mime = output === 'jpg' ? 'image/jpeg' : `image/${output}`;
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, mime, 0.92));
    if (!blob) throw new Error('Не удалось создать изображение.');
    return blob;
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function convertSheet(file: File, output: string) {
  const XLSX = await import('@e965/xlsx');
  const workbook = XLSX.read(await file.arrayBuffer(), { type: 'array', cellDates: true });
  const bookType = output as 'xlsx' | 'csv' | 'ods';
  const data = XLSX.write(workbook, { type: 'array', bookType });
  const mime = output === 'csv' ? 'text/csv;charset=utf-8' : 'application/octet-stream';
  return new Blob([data], { type: mime });
}

async function convertText(file: File, output: string) {
  const text = await file.text();
  if (output === 'html') {
    const escaped = text.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    return new Blob([`<!doctype html><meta charset="utf-8"><pre>${escaped}</pre>`], {
      type: 'text/html;charset=utf-8',
    });
  }
  return new Blob([text], { type: 'text/plain;charset=utf-8' });
}

export async function convertFile(file: File, output: OutputFormat) {
  if (output.mode === 'server') {
    throw new Error('SERVER_REQUIRED');
  }
  const extension = getFileExtension(file.name);
  let blob: Blob;
  if (IMAGE_EXTENSIONS.has(extension)) blob = await convertImage(file, output.value);
  else if (SHEET_EXTENSIONS.has(extension)) blob = await convertSheet(file, output.value);
  else if (TEXT_EXTENSIONS.has(extension)) blob = await convertText(file, output.value);
  else throw new Error('Этот маршрут пока требует сервер конвертации.');
  downloadBlob(blob, replaceExtension(file.name, output.value));
  return blob;
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 ** 2) return `${Math.round(bytes / 1024)} КБ`;
  return `${(bytes / 1024 ** 2).toFixed(1)} МБ`;
}
