// @vitest-environment jsdom

import { describe, expect, it } from 'vitest';

import type { MaterialFile } from '@/entities/plan';

import {
  convertFileForPreview,
  isBrowserPresentationFile,
  isDocxFile,
  isLegacyDocFile,
  isMarkdownFile,
  isSpreadsheetFile,
} from './previewConverters';

function file(name: string, type = ''): MaterialFile {
  return { id: name, name, type, size: 0, createdAt: '2026-12-05T00:00:00.000Z' };
}

describe('preview converters', () => {
  it('detects supported browser conversion formats', () => {
    expect(isDocxFile(file('report.docx'))).toBe(true);
    expect(isMarkdownFile(file('notes.md'))).toBe(true);
    expect(isSpreadsheetFile(file('registry.xlsx'))).toBe(true);
    expect(isSpreadsheetFile(file('registry.csv'))).toBe(true);
    expect(isBrowserPresentationFile(file('meeting.pptx'))).toBe(true);
    expect(isBrowserPresentationFile(file('legacy.ppt'))).toBe(false);
    expect(isDocxFile(file('legacy.doc'))).toBe(false);
    expect(isLegacyDocFile(file('legacy.doc'))).toBe(true);
  });

  it('sanitizes dangerous Markdown HTML', async () => {
    const preview = await convertFileForPreview(
      file('notes.md', 'text/markdown'),
      new Blob(['# Заголовок\n<img src=x onerror="alert(1)"><script>alert(2)</script>']),
    );

    expect(preview?.kind).toBe('html');
    if (preview?.kind !== 'html') return;
    expect(preview.html).toContain('<h1>Заголовок</h1>');
    expect(preview.html).not.toContain('onerror');
    expect(preview.html).not.toContain('<script');
  });
});
