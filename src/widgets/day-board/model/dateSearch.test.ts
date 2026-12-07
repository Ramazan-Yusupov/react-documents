import { describe, expect, it } from 'vitest';

import { createDateMatcher } from './dateSearch';

describe('поиск по календарной дате', () => {
  it.each([
    ['7', '2026-12-07'],
    ['7.12', '2026-12-07'],
    ['07.12.26', '2026-12-07'],
    ['07.12.2026', '2026-12-07'],
  ])('распознаёт запрос %s', (query, date) => {
    expect(createDateMatcher(query)?.(date)).toBe(true);
  });

  it('для дня и месяца не требует конкретный год', () => {
    expect(createDateMatcher('7.12')?.('2027-12-07')).toBe(true);
  });

  it.each(['0', '32', '31.02.26', '7 декабря', '1911'])(
    'не принимает некорректный запрос %s как дату',
    (query) => {
      expect(createDateMatcher(query)).toBeNull();
    },
  );
});
