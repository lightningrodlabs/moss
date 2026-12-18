// A group's relay for WebRTC (experimental): TURN/STUN servers a tool adds to
// an RTCPeerConnection so peers behind strict NATs can still connect. The
// facade of the host service `relay`. The person switches the service on in
// Moss and grants each tool; until then calls reject with a RelayError.

import { callService, isRecord, type ServiceTransport } from './services.js';

export const RELAY_SERVICE = 'relay';

/** The shape of an RTCIceServer, defined here so the API needs no DOM lib. */
export interface RelayIceServer {
  urls: string | string[];
  username?: string;
  credential?: string;
}

/** Why the group's broker refused to issue servers. */
export type RelayRefusal =
  | 'payment'
  | 'quota'
  | 'blocked'
  | 'unauthorized'
  | 'unknown-group'
  | 'clock'
  | 'network'
  | 'bad-reply'
  | 'provider';

const REFUSALS: readonly RelayRefusal[] = [
  'payment',
  'quota',
  'blocked',
  'unauthorized',
  'unknown-group',
  'clock',
  'network',
  'bad-reply',
  'provider',
];

/**
 * `denied`: the person has not granted this tool the relay. `unavailable`:
 * the relay is switched off in Moss or does not exist.
 */
export class RelayError extends Error {
  readonly reason: RelayRefusal | 'denied' | 'unavailable';
  constructor(reason: RelayRefusal | 'denied' | 'unavailable', message?: string) {
    super(message ?? `Relay refused: ${reason}`);
    this.name = 'RelayError';
    this.reason = reason;
  }
}

/** @experimental The shape can change before it is stable. */
export interface RelayApi {
  /** Whether a group of this tool has a relay. Asks nothing and sends nothing. */
  available(): Promise<boolean>;
  /** Relay servers to add to an RTCPeerConnection. Rejects with RelayError. */
  iceServers(): Promise<{ iceServers: RelayIceServer[]; expiresAt: number }>;
}

/** Turns a host error into a RelayError when it is one the relay defines. */
function toRelayError(e: unknown): unknown {
  const message = e instanceof Error ? e.message : String(e);
  const refusal = REFUSALS.find((r) => message.includes(`relay:${r}`));
  if (refusal) return new RelayError(refusal, message);
  if (/was denied access to Relay|has no access to Relay yet/.test(message)) {
    return new RelayError('denied', message);
  }
  if (/Relay is switched off in Moss settings|Unknown relay/.test(message)) {
    return new RelayError('unavailable', message);
  }
  return e;
}

export function createRelayApi(transport: ServiceTransport): RelayApi {
  return {
    available: async () => {
      const reply = await callService(transport, RELAY_SERVICE, 'status');
      if (!isRecord(reply) || !Array.isArray(reply.groups)) {
        throw new Error('Bad relay status reply');
      }
      return reply.groups.length > 0;
    },
    iceServers: async () => {
      let reply: unknown;
      try {
        reply = await callService(transport, RELAY_SERVICE, 'ice-servers');
      } catch (e) {
        throw toRelayError(e);
      }
      if (
        !isRecord(reply) ||
        !Array.isArray(reply.iceServers) ||
        typeof reply.expiresAt !== 'number'
      ) {
        throw new Error('Bad relay ice-servers reply');
      }
      return { iceServers: reply.iceServers as RelayIceServer[], expiresAt: reply.expiresAt };
    },
  };
}
