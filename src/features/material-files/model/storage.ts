const DATABASE_NAME = 'documents-material-files';
const STORE_NAME = 'files';
const SEARCH_STORE_NAME = 'file-search-index';
const DATABASE_VERSION = 2;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
      if (!database.objectStoreNames.contains(SEARCH_STORE_NAME))
        database.createObjectStore(SEARCH_STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(request.error ?? new Error('Не удалось открыть хранилище файлов.'));
  });
}

export async function saveMaterialFile(id: string, file: File): Promise<void> {
  await saveMaterialBlob(id, file);
}

export async function saveMaterialBlob(id: string, blob: Blob): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).put(blob, id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Не удалось сохранить файл.'));
  });
  database.close();
}

export async function readLocalMaterialFile(id: string): Promise<Blob | null> {
  const database = await openDatabase();
  const result = await new Promise<Blob | null>((resolve, reject) => {
    const transaction = database.transaction(STORE_NAME, 'readonly');
    const request = transaction.objectStore(STORE_NAME).get(id);
    request.onsuccess = () => resolve(request.result instanceof Blob ? request.result : null);
    request.onerror = () => reject(request.error ?? new Error('Не удалось прочитать файл.'));
  });
  database.close();
  return result;
}

export interface CloudMaterialFileContext {
  fileName: string;
  mimeType: string;
  materialId: string;
  day: number;
}

export async function readMaterialFile(
  id: string,
  context?: CloudMaterialFileContext,
): Promise<Blob | null> {
  const local = await readLocalMaterialFile(id);
  if (local) return local;

  const { downloadCloudMaterialFile } = await import('./cloudStorage');
  return downloadCloudMaterialFile(id, context);
}

export async function deleteLocalMaterialFile(id: string): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction([STORE_NAME, SEARCH_STORE_NAME], 'readwrite');
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.objectStore(SEARCH_STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Не удалось удалить локальный файл.'));
  });
  database.close();
}

export interface LocalFileSearchIndex {
  version?: number;
  text: string;
  method: 'text' | 'pdf' | 'docx' | 'ocr' | 'pdf-ocr' | 'unsupported';
  pageCount?: number;
  indexedAt: string;
}

export async function saveLocalFileSearchIndex(
  id: string,
  index: LocalFileSearchIndex,
): Promise<void> {
  const database = await openDatabase();
  await new Promise<void>((resolve, reject) => {
    const transaction = database.transaction(SEARCH_STORE_NAME, 'readwrite');
    transaction.objectStore(SEARCH_STORE_NAME).put(index, id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(transaction.error ?? new Error('Не удалось сохранить поисковый индекс файла.'));
  });
  database.close();
}

export async function readLocalFileSearchIndex(id: string): Promise<LocalFileSearchIndex | null> {
  const database = await openDatabase();
  const result = await new Promise<LocalFileSearchIndex | null>((resolve, reject) => {
    const transaction = database.transaction(SEARCH_STORE_NAME, 'readonly');
    const request = transaction.objectStore(SEARCH_STORE_NAME).get(id);
    request.onsuccess = () => {
      const value = request.result as LocalFileSearchIndex | undefined;
      resolve(value && typeof value.text === 'string' && value.indexedAt ? value : null);
    };
    request.onerror = () =>
      reject(request.error ?? new Error('Не удалось прочитать поисковый индекс файла.'));
  });
  database.close();
  return result;
}
