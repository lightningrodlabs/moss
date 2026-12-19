import { describe, expect, it } from 'vitest';
import type { RelayConfig } from '@theweave/turn-broker-client';
import { GROUP_RELAY_NAME, decodeRelayRecord, encodeRelayRecord } from './relay-record.js';

const config: RelayConfig = {
  version: 1,
  brokerUrl: 'https://broker.example.com',
  groupId: 'g1',
  token: 'tok',
  label: 'Team relay',
};

describe('relay record', () => {
  it('names the metadata entry turn-relay', () => {
    expect(GROUP_RELAY_NAME).toBe('turn-relay');
  });

  it('round trips a config', () => {
    expect(decodeRelayRecord(encodeRelayRecord(config))).toEqual(config);
  });

  it('decodes a cleared record to undefined', () => {
    expect(encodeRelayRecord(null)).toBe('{"version":1,"brokerUrl":""}');
    expect(decodeRelayRecord(encodeRelayRecord(null))).toBeUndefined();
  });

  it('decodes undefined data, bad JSON and http brokers to undefined', () => {
    expect(decodeRelayRecord(undefined)).toBeUndefined();
    expect(decodeRelayRecord('{nope')).toBeUndefined();
    expect(
      decodeRelayRecord(encodeRelayRecord({ ...config, brokerUrl: 'http://broker.example.com' })),
    ).toBeUndefined();
  });

  it('allows localhost http when asked', () => {
    const local = { ...config, brokerUrl: 'http://localhost:8787' };
    expect(decodeRelayRecord(encodeRelayRecord(local), { allowLocalHttp: true })).toEqual(local);
  });
});
