import { describe, expect, it } from 'vitest';
import type { AudioSourceGrantInfo } from '@theweave/moss-types';

import { accessRows, activeCaptures, appletIdOfCallerKey } from './access-rows';
import type { ServiceGrantView } from '../../services/services-state';

const grant = (service: string, callerName: string, decision: 'granted' | 'denied' = 'granted') =>
  ({
    service,
    callerKey: `applet:${callerName}`,
    callerName,
    scope: '',
    decision,
    destinations: [],
    decidedAt: 0,
  }) satisfies ServiceGrantView;

const capture = (toolName: string, startedAt: number): AudioSourceGrantInfo => ({
  grantId: `g-${toolName}`,
  toolName,
  label: 'Speakers',
  canExcludeSelf: true,
  startedAt,
  counters: { chunksDropped: 0, backlogDropped: 0, stalls: 0 } as AudioSourceGrantInfo['counters'],
});

describe('accessRows', () => {
  it('lists a service’s stored decisions, allowed before denied, then by name', () => {
    const rows = accessRows('asr', [
      grant('asr', 'Zed'),
      grant('asr', 'Notes', 'denied'),
      grant('asr', 'Alpha'),
      grant('membrane', 'X'),
    ]);
    expect(rows.map((g) => g.callerName)).toEqual(['Alpha', 'Zed', 'Notes']);
  });

  it('is empty for a service with no stored decisions', () => {
    expect(accessRows('audio-sources', [grant('asr', 'Zed')])).toEqual([]);
  });
});

describe('activeCaptures', () => {
  it('lists the captures oldest first without changing its input', () => {
    const input = [capture('Presence', 20), capture('Notes', 10)];
    expect(activeCaptures(input).map((c) => c.toolName)).toEqual(['Notes', 'Presence']);
    expect(input.map((c) => c.toolName)).toEqual(['Presence', 'Notes']);
  });
});

describe('appletIdOfCallerKey', () => {
  it('gives the applet id of an applet caller', () => {
    expect(appletIdOfCallerKey('applet:uhCkkAbc')).toBe('uhCkkAbc');
  });

  it('gives undefined for a cross-group caller', () => {
    expect(appletIdOfCallerKey('cross-group:tool-1')).toBeUndefined();
  });
});
