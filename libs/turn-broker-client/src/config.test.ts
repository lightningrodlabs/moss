import { describe, expect, it } from 'vitest';
import { parseRelayConfig } from './config.js';

const valid = (over: Record<string, unknown> = {}): string =>
  JSON.stringify({ version: 1, brokerUrl: 'https://b.example', groupId: 'g1', token: 't', ...over });

describe('parseRelayConfig', () => {
  it('accepts a valid HTTPS record', () => {
    expect(parseRelayConfig(valid({ label: 'L' }))).toEqual({
      version: 1,
      brokerUrl: 'https://b.example',
      groupId: 'g1',
      token: 't',
      label: 'L',
    });
  });
  it('rejects bad input', () => {
    expect(parseRelayConfig(valid({ brokerUrl: 'http://b.example' }))).toBeUndefined();
    expect(parseRelayConfig(valid({ brokerUrl: '' }))).toBeUndefined();
    expect(parseRelayConfig(valid({ version: 2 }))).toBeUndefined();
    expect(parseRelayConfig('not json')).toBeUndefined();
  });
  it('allows local http only when asked', () => {
    const text = valid({ brokerUrl: 'http://localhost:8787' });
    expect(parseRelayConfig(text)).toBeUndefined();
    expect(parseRelayConfig(text, { allowLocalHttp: true })?.brokerUrl).toBe('http://localhost:8787');
    expect(
      parseRelayConfig(valid({ brokerUrl: 'http://evil.example' }), { allowLocalHttp: true }),
    ).toBeUndefined();
  });
});
