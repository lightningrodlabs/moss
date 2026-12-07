import { describe, it, expect } from 'vitest';
import { encodeHashToBase64 } from '@holochain/client';
import { unjoinedAppletHashesKey } from './unjoined-applets-key';

const hash = (fill: number) => {
  const h = new Uint8Array(39);
  h.set([0x84, 0x21, 0x24]);
  h.fill(fill, 3);
  return h;
};

describe('unjoinedAppletHashesKey', () => {
  it('keys the list by the applet hashes, sorted', () => {
    const a = hash(1);
    const b = hash(2);
    const key = unjoinedAppletHashesKey([
      [b, 'entry-b'],
      [a, 'entry-a'],
    ]);
    expect(key).toBe([encodeHashToBase64(a), encodeHashToBase64(b)].sort().join(','));
  });

  it('is empty for no applets', () => {
    expect(unjoinedAppletHashesKey([])).toBe('');
  });
});
