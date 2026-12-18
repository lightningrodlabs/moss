import { describe, expect, it } from 'vitest';
import type { ServiceDescription } from '@theweave/api';

import { LOCAL_NETWORK_ID, serviceNav } from './service-nav';

const described = (id: string, enabled: boolean): ServiceDescription => ({
  id,
  name: id,
  enabled,
  egress: 'local',
  ops: [],
});

describe('serviceNav', () => {
  it('puts the known services in a fixed order and Local Network last', () => {
    const nav = serviceNav(
      [described('membrane', false), described('audio-sources', true), described('asr', true)],
      true,
    );
    expect(nav.map((e) => e.id)).toEqual(['asr', 'audio-sources', 'membrane', LOCAL_NETWORK_ID]);
  });

  it('places an unknown service after the known ones, by id', () => {
    const nav = serviceNav(
      [described('zeta', false), described('asr', true), described('git', false)],
      false,
    );
    expect(nav.map((e) => e.id)).toEqual(['asr', 'git', 'zeta', LOCAL_NETWORK_ID]);
  });

  it('puts Relay between Audio Sources and Membrane', () => {
    const nav = serviceNav(
      [described('membrane', false), described('relay', false), described('audio-sources', true)],
      false,
    );
    expect(nav.map((e) => e.id)).toEqual(['audio-sources', 'relay', 'membrane', LOCAL_NETWORK_ID]);
  });

  it('carries each switch, with Local Network off until its state is known', () => {
    const nav = serviceNav([described('asr', true)], undefined);
    expect(nav).toEqual([
      { id: 'asr', enabled: true },
      { id: LOCAL_NETWORK_ID, enabled: false },
    ]);
  });
});
