import { describe, expect, it } from 'vitest';
import { createFilename, extractShortId, sanitizeTitle } from '../../src/utils/sanitize.js';

describe('sanitizeTitle', () => {
  it('normalizes titles for filenames', () => {
    expect(sanitizeTitle('  Sprint Retro: Q2!  ')).toBe('sprint-retro-q2');
  });
});

describe('extractShortId', () => {
  it('uses the tail of the ID because Otter IDs can share prefixes', () => {
    expect(extractShortId('COMMONPREFIXA1B2C3D4E5')).toBe('A1B2C3D4E5');
  });

  it('removes non-alphanumeric characters before taking the suffix', () => {
    expect(extractShortId('abc-def-1234567890')).toBe('1234567890');
  });
});

describe('createFilename', () => {
  it('uses an untitled fallback when a title has no safe filename characters', () => {
    expect(createFilename('!!!', 'COMMONPREFIXA1B2C3D4E5')).toBe('untitled-A1B2C3D4E5.md');
  });
});
