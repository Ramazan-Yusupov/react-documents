import { z } from 'zod';
import type { ConversionHistoryItem } from './conversion';

const STORAGE_KEY = 'documents-conversion-history-v1';
const itemSchema = z.object({
  id: z.string(),
  inputName: z.string(),
  inputFormat: z.string(),
  outputFormat: z.string(),
  inputSize: z.number(),
  outputSize: z.number().optional(),
  status: z.enum(['success', 'processing', 'server-required', 'error']),
  createdAt: z.string(),
  message: z.string().optional(),
  cloudId: z.string().optional(),
  outputUrl: z.string().optional(),
});

export function loadConversionHistory(): ConversionHistoryItem[] {
  try {
    const result = z
      .array(itemSchema)
      .safeParse(JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]'));
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

export function saveConversionHistory(items: ConversionHistoryItem[]) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(items.slice(0, 50)));
}
