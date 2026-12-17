import { describe, expect, it } from 'vitest';
import type { ServiceDescription } from '@theweave/api';

import { LOCAL_DISCOVERY_ID, serviceNav } from './service-nav';

const described = (id: string, enabled: boolean): ServiceDescription => ({
  id,
  name: id,
  enabled,
  egress: 'local',
  ops: [],
});

describe('serviceNav', () => {
  it('puts the known services in a fixed order and Local Discovery last', () => {
    const nav = serviceNav(
      [described('membrane', false), described('audio-sources', true), described('asr', true)],
      true,
    );
    expect(nav.map((e) => e.id)).toEqual(['asr', 'audio-sources', 'membrane', LOCAL_DISCOVERY_ID]);
  });

  it('places an unknown service after the known ones, by id', () => {
    const nav = serviceNav(
      [described('zeta', false), described('asr', true), described('git', false)],
      false,
    );
    expect(nav.map((e) => e.id)).toEqual(['asr', 'git', 'zeta', LOCAL_DISCOVERY_ID]);
  });

  it('carries each switch, with Local Discovery off until its state is known', () => {
    const nav = serviceNav([described('asr', true)], undefined);
    expect(nav).toEqual([
      { id: 'asr', enabled: true },
      { id: LOCAL_DISCOVERY_ID, enabled: false },
    ]);
  });
});
