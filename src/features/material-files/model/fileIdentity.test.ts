import { describe, expect, it } from 'vitest';

import { createContentIdentity, normalizeFileName } from './fileIdentity';

describe('material file identity', () => {
  it('normalizes names without removing their extension', () => {
    expect(normalizeFileName('  Test   Image.JPG ')).toBe('test image.jpg');
  });

  it('allows equal content in different file extensions', () => {
    expect(createContentIdentity('test-image.jpg', 'same-checksum')).not.toBe(
      createContentIdentity('test-image.jpeg', 'same-checksum'),
    );
    expect(createContentIdentity('slides.pptx', 'same-checksum')).not.toBe(
      createContentIdentity('slides.ppsx', 'same-checksum'),
    );
  });

  it('detects equal content inside the same extension even after rename', () => {
    expect(createContentIdentity('original.pdf', 'same-checksum')).toBe(
      createContentIdentity('renamed.PDF', 'same-checksum'),
    );
  });
});
