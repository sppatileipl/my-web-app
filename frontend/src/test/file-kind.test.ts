import { describe, expect, it } from 'vitest';
import { viewKind } from '../lib/file-kind';

const bytes = (s: string | number[]) => (typeof s === 'string' ? new TextEncoder().encode(s) : new Uint8Array(s));

describe('viewKind', () => {
  it('shows real PDFs, PNGs and JPEGs', () => {
    expect(viewKind('Report-1.PDF', bytes('%PDF-1.7'))).toEqual({ kind: 'pdf', type: 'application/pdf' });
    expect(viewKind('photo.png', bytes([0x89, 0x50, 0x4e, 0x47, 0x0d]))).toEqual({ kind: 'image', type: 'image/png' });
    expect(viewKind('photo.jpeg', bytes([0xff, 0xd8, 0xff, 0xe0]))).toEqual({ kind: 'image', type: 'image/jpeg' });
  });

  it('downloads a file whose content does not match its name', () => {
    expect(viewKind('report.pdf', bytes('<html><script>'))).toBeNull();
    expect(viewKind('report.pdf', bytes('<svg onload='))).toBeNull();
    expect(viewKind('photo.jpg', bytes('%PDF-1.7'))).toBeNull();
  });

  it('downloads other types such as Word, Excel and SVG', () => {
    expect(viewKind('report.docx', bytes([0x50, 0x4b, 0x03, 0x04]))).toBeNull();
    expect(viewKind('data.xlsx', bytes([0x50, 0x4b, 0x03, 0x04]))).toBeNull();
    expect(viewKind('logo.svg', bytes('<svg'))).toBeNull();
    expect(viewKind('noextension', bytes('%PDF-1.7'))).toBeNull();
  });
});
