import type { MaterialFile } from '@/entities/plan';
import { supabase } from '@/shared/config/supabase';
import type { PDFPageProxy } from 'pdfjs-dist';

import {
  readLocalFileSearchIndex,
  readLocalMaterialFile,
  saveLocalFileSearchIndex,
  type LocalFileSearchIndex,
} from './storage';

const MAX_INDEXED_CHARACTERS = 500_000;
const SEARCH_INDEX_VERSION = 2;
const MAX_OCR_PDF_PAGES = 15;
const MAX_OCR_RENDER_PIXELS = 2_500_000;
const MIN_PDF_PAGE_TEXT_CHARACTERS = 24;
const PLAIN_TEXT_EXTENSIONS = new Set(['txt', 'md', 'markdown', 'csv', 'json', 'xml', 'log']);
const OCR_IMAGE_EXTENSIONS = new Set(['png', 'jpg', 'jpeg', 'webp', 'bmp', 'tif', 'tiff']);

type TesseractModule = typeof import('tesseract.js');
type TesseractWorker = Awaited<ReturnType<TesseractModule['createWorker']>>;

let ocrWorkerPromise: Promise<TesseractWorker> | null = null;
let ocrQueue: Promise<void> = Promise.resolve();
const activeIndexing = new Map<string, Promise<LocalFileSearchIndex | null>>();

export interface FileTextSearchMatch {
  fileId: string;
  snippet: string;
  pageCount?: number;
}

export interface FileIndexingProgress {
  processed: number;
  total: number;
  currentFileName?: string;
}

export async function indexMaterialFileText(
  fileId: string,
  blob: Blob,
  fileName: string,
): Promise<LocalFileSearchIndex | null> {
  const existing = await readLocalFileSearchIndex(fileId);
  if (existing?.version === SEARCH_INDEX_VERSION) return existing;
  const active = activeIndexing.get(fileId);
  if (active) return active;

  const indexing = extractAndSaveFileText(fileId, blob, fileName);
  activeIndexing.set(fileId, indexing);
  try {
    return await indexing;
  } finally {
    activeIndexing.delete(fileId);
  }
}

async function extractAndSaveFileText(fileId: string, blob: Blob, fileName: string) {
  const extracted = await extractText(blob, fileName);

  const index: LocalFileSearchIndex = {
    ...(extracted ?? { text: '', method: 'unsupported' as const }),
    version: SEARCH_INDEX_VERSION,
    text: normalizeExtractedText(extracted?.text ?? '').slice(0, MAX_INDEXED_CHARACTERS),
    indexedAt: new Date().toISOString(),
  };
  await saveLocalFileSearchIndex(fileId, index);

  if (supabase) {
    await supabase
      .from('material_files')
      .update({
        extracted_text: index.text,
        conversion_status: index.method === 'unsupported' ? 'unsupported' : 'ready',
        conversion_error: null,
      })
      .eq('id', fileId);
  }

  return index;
}

export async function ensureLocalMaterialFilesIndexed(
  files: MaterialFile[],
  onProgress?: (progress: FileIndexingProgress) => void,
): Promise<void> {
  const uniqueFiles = [...new Map(files.map((file) => [file.id, file])).values()];
  const pending: Array<{ file: MaterialFile; blob: Blob }> = [];
  for (const file of uniqueFiles) {
    const existing = await readLocalFileSearchIndex(file.id);
    if (existing?.version === SEARCH_INDEX_VERSION) continue;
    const blob = await readLocalMaterialFile(file.id);
    if (!blob) continue;
    pending.push({ file, blob });
  }

  onProgress?.({ processed: 0, total: pending.length, currentFileName: pending[0]?.file.name });
  for (const [index, { file, blob }] of pending.entries()) {
    onProgress?.({ processed: index, total: pending.length, currentFileName: file.name });
    try {
      await indexMaterialFileText(file.id, blob, file.name);
    } catch {
      // Неподдерживаемые и повреждённые файлы не должны мешать общему поиску.
    }
    onProgress?.({
      processed: index + 1,
      total: pending.length,
      currentFileName: pending[index + 1]?.file.name,
    });
  }
}

export async function searchMaterialFileText(
  query: string,
  files: MaterialFile[],
): Promise<Map<string, FileTextSearchMatch>> {
  const normalizedQuery = normalizeForSearch(query);
  const matches = new Map<string, FileTextSearchMatch>();
  if (!normalizedQuery) return matches;

  const uniqueFiles = [...new Map(files.map((file) => [file.id, file])).values()];
  await Promise.all(
    uniqueFiles.map(async (file) => {
      const index = await readLocalFileSearchIndex(file.id);
      if (!index) return;
      const position = normalizeForSearch(index.text).indexOf(normalizedQuery);
      if (position < 0) return;
      matches.set(file.id, {
        fileId: file.id,
        snippet: createSnippet(index.text, position, query.length),
        pageCount: index.pageCount,
      });
    }),
  );

  if (!supabase || uniqueFiles.length === 0) return matches;
  const fileIds = uniqueFiles.map((file) => file.id);
  for (let offset = 0; offset < fileIds.length; offset += 100) {
    const { data } = await supabase
      .from('material_files')
      .select('id,extracted_text')
      .in('id', fileIds.slice(offset, offset + 100))
      .not('extracted_text', 'is', null);
    for (const row of data ?? []) {
      if (matches.has(row.id) || typeof row.extracted_text !== 'string') continue;
      const position = normalizeForSearch(row.extracted_text).indexOf(normalizedQuery);
      if (position < 0) continue;
      matches.set(row.id, {
        fileId: row.id,
        snippet: createSnippet(row.extracted_text, position, query.length),
      });
    }
  }
  return matches;
}

async function extractText(
  blob: Blob,
  fileName: string,
): Promise<Omit<LocalFileSearchIndex, 'indexedAt'> | null> {
  const extension = fileExtension(fileName);
  if (PLAIN_TEXT_EXTENSIONS.has(extension) || blob.type.startsWith('text/')) {
    return { text: await blob.text(), method: 'text' };
  }
  if (extension === 'docx') {
    const mammoth = await import('mammoth');
    const result = await mammoth.extractRawText({ arrayBuffer: await blob.arrayBuffer() });
    return { text: result.value, method: 'docx' };
  }
  if (extension === 'pdf' || blob.type === 'application/pdf') {
    const pdfjs = await import('pdfjs-dist');
    pdfjs.GlobalWorkerOptions.workerSrc = new URL(
      'pdfjs-dist/build/pdf.worker.min.mjs',
      import.meta.url,
    ).toString();
    const document = await pdfjs.getDocument({ data: await blob.arrayBuffer() }).promise;
    const pages: string[] = [];
    let indexedCharacters = 0;
    let ocrPageCount = 0;
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const textLayer = content.items
        .map((item) => ('str' in item ? item.str : ''))
        .filter(Boolean)
        .join(' ');
      let text = textLayer;
      const operatorList = await page.getOperatorList();
      const containsRasterImage = operatorList.fnArray.some(
        (operator) =>
          operator === pdfjs.OPS.paintImageXObject ||
          operator === pdfjs.OPS.paintInlineImageXObject ||
          operator === pdfjs.OPS.paintImageMaskXObject,
      );
      if (
        (normalizeExtractedText(textLayer).length < MIN_PDF_PAGE_TEXT_CHARACTERS ||
          containsRasterImage) &&
        ocrPageCount < MAX_OCR_PDF_PAGES
      ) {
        const ocrText = await recognizePdfPage(page);
        text = [textLayer, ocrText].filter((value) => value.trim()).join('\n');
        ocrPageCount += 1;
      }
      pages.push(text);
      indexedCharacters += text.length;
      if (indexedCharacters >= MAX_INDEXED_CHARACTERS) break;
    }
    return {
      text: pages.join('\n'),
      method: ocrPageCount > 0 ? 'pdf-ocr' : 'pdf',
      pageCount: document.numPages,
    };
  }
  if (OCR_IMAGE_EXTENSIONS.has(extension) || blob.type.startsWith('image/')) {
    return {
      text: await recognizeImage(await resizeImageForOcr(blob)),
      method: 'ocr',
      pageCount: 1,
    };
  }
  return null;
}

async function recognizePdfPage(page: PDFPageProxy) {
  const baseViewport = page.getViewport({ scale: 1 });
  const desiredScale = Math.min(
    1.6,
    Math.sqrt(MAX_OCR_RENDER_PIXELS / (baseViewport.width * baseViewport.height)),
  );
  const viewport = page.getViewport({ scale: Math.max(1, desiredScale) });
  const canvas = document.createElement('canvas');
  canvas.width = Math.ceil(viewport.width);
  canvas.height = Math.ceil(viewport.height);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) return '';
  await page.render({ canvas, canvasContext: context, viewport }).promise;
  return recognizeImage(canvas);
}

async function resizeImageForOcr(blob: Blob): Promise<Blob | HTMLCanvasElement> {
  if (!globalThis.createImageBitmap) return blob;
  try {
    const bitmap = await createImageBitmap(blob);
    const pixels = bitmap.width * bitmap.height;
    if (pixels <= MAX_OCR_RENDER_PIXELS) {
      bitmap.close();
      return blob;
    }
    const scale = Math.sqrt(MAX_OCR_RENDER_PIXELS / pixels);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      bitmap.close();
      return blob;
    }
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = 'high';
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    bitmap.close();
    return canvas;
  } catch {
    return blob;
  }
}

function recognizeImage(image: Blob | HTMLCanvasElement): Promise<string> {
  const result = ocrQueue.then(async () => {
    const worker = await getOcrWorker();
    const recognition = await worker.recognize(image);
    return recognition.data.text;
  });
  ocrQueue = result.then(
    () => undefined,
    () => undefined,
  );
  return result;
}

async function getOcrWorker() {
  if (!ocrWorkerPromise) {
    ocrWorkerPromise = import('tesseract.js')
      .then(({ createWorker }) => createWorker(['rus', 'eng']))
      .catch((error) => {
        ocrWorkerPromise = null;
        throw error;
      });
  }
  return ocrWorkerPromise;
}

function normalizeExtractedText(value: string) {
  return value
    .split('\u0000')
    .join('')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function normalizeForSearch(value: string) {
  return value.toLocaleLowerCase('ru-RU').replace(/\s+/g, ' ').trim();
}

function createSnippet(text: string, position: number, queryLength: number) {
  const start = Math.max(0, position - 70);
  const end = Math.min(text.length, position + queryLength + 110);
  return `${start > 0 ? '…' : ''}${text.slice(start, end).replace(/\s+/g, ' ').trim()}${end < text.length ? '…' : ''}`;
}

function fileExtension(name: string) {
  const dot = name.lastIndexOf('.');
  return dot >= 0 ? name.slice(dot + 1).toLocaleLowerCase('en-US') : '';
}
