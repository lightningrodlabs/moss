import { describe, expect, it } from 'vitest';
import type { AudioSourceGrantInfo } from '@theweave/moss-types';

import { permissionRows } from './permission-rows';
import type { ServiceGrantView } from '../../../services/services-state';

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

describe('permissionRows', () => {
  it('lists a service’s stored decisions, allowed before denied, then by name', () => {
    const rows = permissionRows(
      'asr',
      [
        grant('asr', 'Zed'),
        grant('asr', 'Notes', 'denied'),
        grant('asr', 'Alpha'),
        grant('membrane', 'X'),
      ],
      [],
    );
    expect(rows.map((r) => (r.kind === 'grant' ? r.grant.callerName : ''))).toEqual([
      'Alpha',
      'Zed',
      'Notes',
    ]);
  });

  it('lists the live captures of Audio Sources, oldest first', () => {
    const rows = permissionRows(
      'audio-sources',
      [],
      [capture('Presence', 20), capture('Notes', 10)],
    );
    expect(rows).toEqual([
      { kind: 'capture', capture: expect.objectContaining({ toolName: 'Notes' }) },
      { kind: 'capture', capture: expect.objectContaining({ toolName: 'Presence' }) },
    ]);
  });

  it('gives other services no capture rows', () => {
    expect(permissionRows('asr', [], [capture('Presence', 1)])).toEqual([]);
  });
});
