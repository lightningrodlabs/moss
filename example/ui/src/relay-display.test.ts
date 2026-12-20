import { describe, expect, it } from 'vitest';
import { describeRelayError, describeRelayServers } from './relay-display';

class RelayError extends Error {
  constructor(readonly reason: string) {
    super(reason);
    this.name = 'RelayError';
  }
}

const NOW = 1_000_000_000_000;

describe('describeRelayServers', () => {
  const servers = {
    iceServers: [
      {
        urls: ['turn:a.example:3478', 'turns:a.example:5349'],
        username: 'user-secret',
        credential: 'cred-secret',
      },
      { urls: 'stun:b.example:3478' },
    ],
    expiresAt: NOW + 24 * 3600 * 1000,
  };

  it('lists every URL and the time until expiry', () => {
    const text = describeRelayServers(servers, NOW);
    expect(text).toContain('turn:a.example:3478');
    expect(text).toContain('turns:a.example:5349');
    expect(text).toContain('stun:b.example:3478');
    expect(text).toContain('expires in 24 h');
  });

  it('never shows the username or the credential', () => {
    const text = describeRelayServers(servers, NOW);
    expect(text).not.toContain('user-secret');
    expect(text).not.toContain('cred-secret');
  });

  it('says so when the credentials have expired', () => {
    expect(describeRelayServers({ ...servers, expiresAt: NOW - 1 }, NOW)).toContain('expired');
  });

  it('uses minutes for under an hour', () => {
    expect(describeRelayServers({ ...servers, expiresAt: NOW + 90_000 }, NOW)).toContain(
      'expires in 2 min',
    );
  });
});

describe('describeRelayError', () => {
  it('words a refusal reason in plain language', () => {
    expect(describeRelayError(new RelayError('blocked'))).toBe('The steward blocked this device.');
    expect(describeRelayError(new RelayError('denied'))).toContain('not allowed');
  });

  it('falls back to the message for other errors', () => {
    expect(describeRelayError(new Error('boom'))).toBe('boom');
  });
});
