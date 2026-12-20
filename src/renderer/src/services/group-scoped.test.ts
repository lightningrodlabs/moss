import { describe, expect, it } from 'vitest';

import { isGroupScopedService } from './group-scoped';

describe('isGroupScopedService', () => {
  it('is true for the relay and the membrane', () => {
    expect(isGroupScopedService('relay')).toBe(true);
    expect(isGroupScopedService('membrane')).toBe(true);
  });

  it('is false for services that are not about a group', () => {
    expect(isGroupScopedService('asr')).toBe(false);
    expect(isGroupScopedService('audio-sources')).toBe(false);
  });
});
