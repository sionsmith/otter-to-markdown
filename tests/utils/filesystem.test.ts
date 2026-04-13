import { describe, expect, it } from 'vitest';
import path from 'path';
import { createDatePath } from '../../src/utils/filesystem.js';

describe('createDatePath', () => {
  it('uses the UTC date for output paths', () => {
    expect(createDatePath(new Date('2026-04-13T23:30:00Z'), '/notes')).toBe(
      path.join('/notes', '2026', '04', '13'),
    );
  });
});
