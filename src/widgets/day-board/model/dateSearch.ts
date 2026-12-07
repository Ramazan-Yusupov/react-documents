import { parseISODate } from '@/shared/lib';

type DateMatcher = (iso: string) => boolean;

/** Распознаёт запросы вида 7, 7.12, 07.12.26 и 07.12.2026. */
export function createDateMatcher(query: string): DateMatcher | null {
  const value = query.trim();
  const parts = value.split(/[./-]/);
  if (!/^\d{1,2}(?:[./-]\d{1,2}(?:[./-]\d{2}|[./-]\d{4})?)?$/.test(value)) {
    return null;
  }

  const day = Number(parts[0]);
  if (!Number.isInteger(day) || day < 1 || day > 31) return null;
  if (parts.length === 1) return (iso) => parseISODate(iso).getDate() === day;

  const month = Number(parts[1]);
  if (!Number.isInteger(month) || month < 1 || month > 12) return null;
  if (parts.length === 2) {
    return (iso) => {
      const date = parseISODate(iso);
      return date.getDate() === day && date.getMonth() + 1 === month;
    };
  }

  const rawYear = Number(parts[2]);
  const year = parts[2]?.length === 2 ? 2000 + rawYear : rawYear;
  const candidate = new Date(year, month - 1, day, 12);
  if (
    candidate.getFullYear() !== year ||
    candidate.getMonth() + 1 !== month ||
    candidate.getDate() !== day
  ) {
    return null;
  }

  return (iso) => {
    const date = parseISODate(iso);
    return date.getFullYear() === year && date.getMonth() + 1 === month && date.getDate() === day;
  };
}
