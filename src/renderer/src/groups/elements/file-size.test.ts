import { describe, expect, it } from 'vitest';
import { fileSize } from './file-size.js';

describe('fileSize', () => {
  it('uses the largest unit that keeps the number at 1 or more', () => {
    expect(fileSize(0)).toBe('0 B');
    expect(fileSize(999)).toBe('999 B');
    expect(fileSize(1000)).toBe('1 KB');
    expect(fileSize(2_440_000)).toBe('2.4 MB');
    expect(fileSize(999_999)).toBe('1 MB');
    expect(fileSize(100_000_000)).toBe('100 MB');
  });
});
