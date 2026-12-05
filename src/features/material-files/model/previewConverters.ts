import DOMPurify from 'dompurify';
import { marked } from 'marked';

import type { MaterialFile } from '@/entities/plan';

export type HtmlFilePreview = { kind: 'html'; html: string; warnings: string[] };
export type SpreadsheetFilePreview = {
  kind: 'spreadsheet';
  sheets: Array<{ name: string; rows: string[][]; truncated: boolean }>;
};
export type ConvertedFilePreview = HtmlFilePreview | SpreadsheetFilePreview;

const MAX_SHEET_ROWS = 2_000;
const MAX_SHEET_COLUMNS = 100;

export function getFileExtension(file: Pick<MaterialFile, 'name'>) {
  return file.name.split('.').pop()?.toLocaleLowerCase('en-US') ?? '';
}

export function isMarkdownFile(file: Pick<MaterialFile, 'name' | 'type'>) {
  return getFileExtension(file) === 'md' || file.type.toLowerCase() === 'text/markdown';
}

export function isDocxFile(file: Pick<MaterialFile, 'name' | 'type'>) {
  return getFileExtension(file) === 'docx' || file.type.toLowerCase().includes('wordprocessingml');
}

export function isLegacyDocFile(file: Pick<MaterialFile, 'name'>) {
  return getFileExtension(file) === 'doc';
}

export function isSpreadsheetFile(file: Pick<MaterialFile, 'name' | 'type'>) {
  return ['xls', 'xlsx', 'xlsb', 'xlsm', 'ods', 'csv'].includes(getFileExtension(file));
}

export function isBrowserPresentationFile(file: Pick<MaterialFile, 'name' | 'type'>) {
  return ['pptx', 'pptm', 'ppsx', 'potx'].includes(getFileExtension(file));
}

export async function convertFileForPreview(
  file: MaterialFile,
  blob: Blob,
): Promise<ConvertedFilePreview | null> {
  if (isMarkdownFile(file)) {
    const unsafeHtml = await marked.parse(await blob.text(), { gfm: true, breaks: true });
    return { kind: 'html', html: DOMPurify.sanitize(unsafeHtml), warnings: [] };
  }

  if (isDocxFile(file)) {
    const mammoth = await import('mammoth');
    const result = await mammoth.convertToHtml({ arrayBuffer: await blob.arrayBuffer() });
    return {
      kind: 'html',
      html: DOMPurify.sanitize(result.value),
      warnings: result.messages.map((message) => message.message),
    };
  }

  if (isLegacyDocFile(file)) {
    const { toMarkdown } = await import('@mdgate/doc');
    const markdown = await toMarkdown(new Uint8Array(await blob.arrayBuffer()));
    const unsafeHtml = await marked.parse(markdown, { gfm: true, breaks: true });
    return { kind: 'html', html: DOMPurify.sanitize(unsafeHtml), warnings: [] };
  }

  if (isSpreadsheetFile(file)) {
    const XLSX = await import('@e965/xlsx');
    const workbook = XLSX.read(await blob.arrayBuffer(), { type: 'array', cellDates: true });
    const sheets = workbook.SheetNames.map((name) => {
      const worksheet = workbook.Sheets[name];
      const sourceRows = worksheet
        ? XLSX.utils.sheet_to_json<unknown[]>(worksheet, { header: 1, raw: false, defval: '' })
        : [];
      const truncated =
        sourceRows.length > MAX_SHEET_ROWS ||
        sourceRows.some((row) => row.length > MAX_SHEET_COLUMNS);
      const rows = sourceRows
        .slice(0, MAX_SHEET_ROWS)
        .map((row) => row.slice(0, MAX_SHEET_COLUMNS).map((cell) => String(cell ?? '')));
      return { name, rows, truncated };
    });
    return { kind: 'spreadsheet', sheets };
  }

  return null;
}
