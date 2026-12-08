const DATABASE_NAME = 'documents-material-files';
const STORE_NAME = 'files';
const DATABASE_VERSION = 1;

function openDatabase(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAME, DATABASE_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE_NAME)) database.createObjectStore(STORE_NAME);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Не удалось открыть хранилище файлов.'));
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
    transaction.onerror = () => reject(transaction.error ?? new Error('Не удалось сохранить файл.'));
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
    const transaction = database.transaction(STORE_NAME, 'readwrite');
    transaction.objectStore(STORE_NAME).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => reject(transaction.error ?? new Error('Не удалось удалить локальный файл.'));
  });
  database.close();
}
