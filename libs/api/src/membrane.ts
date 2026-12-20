// A group's membrane to the web (experimental): publish pages that anyone can
// read, and pull messages that the public left for the group. The facade of
// the host service `membrane`. The person configures targets in Moss and
// grants each tool each target; until then every call except `targets()`
// rejects.

import { callService, isRecord, type ServiceTransport } from './services.js';

export const MEMBRANE_SERVICE = 'membrane';

/** A place the group publishes to, as the person configured it. */
export interface MembraneTargetInfo {
  id: string;
  name: string;
  /** The Moss group (DNA hash) the target belongs to; only its tools see it. */
  mossGroupId: string;
  gatewayUrl: string;
  groupId: string;
}

/** Text only: the gateway renders it escaped and runs no script. */
export interface MembraneSnapshot {
  title: string;
  sections: Array<{ heading?: string; text: string }>;
  /** Show a form on the public page that sends messages to the group's inbox. */
  acceptSubmissions?: boolean;
}

/**
 * A message from the public. It is untrusted: show it as text and let a
 * person decide before anything from it enters the group's data.
 */
export interface MembraneInboxItem {
  id: string;
  receivedAt: number;
  name?: string;
  text: string;
  untrusted: true;
}

/** @experimental The shape can change before it is stable. */
export interface MembraneApi {
  targets(): Promise<MembraneTargetInfo[]>;
  /** Publishes one page; resolves with its public URL. */
  publish(targetId: string, page: string, snapshot: MembraneSnapshot): Promise<{ url: string }>;
  /** Messages after `after` (a cursor from an earlier pull), oldest first. */
  pullInbox(
    targetId: string,
    after?: string,
  ): Promise<{ items: MembraneInboxItem[]; cursor: string }>;
  /** Deletes pulled messages from the gateway. */
  ackInbox(targetId: string, ids: string[]): Promise<void>;
}

export function createMembraneApi(transport: ServiceTransport): MembraneApi {
  return {
    targets: async () => {
      const reply = await callService(transport, MEMBRANE_SERVICE, 'targets');
      if (!Array.isArray(reply)) throw new Error(`Bad membrane targets reply`);
      return reply as MembraneTargetInfo[];
    },
    publish: async (targetId, page, snapshot) => {
      const reply = await callService(transport, MEMBRANE_SERVICE, 'publish', {
        targetId,
        page,
        snapshot,
      });
      if (!isRecord(reply) || typeof reply.url !== 'string') {
        throw new Error('Bad membrane publish reply');
      }
      return { url: reply.url };
    },
    pullInbox: async (targetId, after) => {
      const reply = await callService(transport, MEMBRANE_SERVICE, 'pull-inbox', {
        targetId,
        ...(after !== undefined ? { after } : {}),
      });
      if (!isRecord(reply) || !Array.isArray(reply.items) || typeof reply.cursor !== 'string') {
        throw new Error('Bad membrane inbox reply');
      }
      return { items: reply.items as MembraneInboxItem[], cursor: reply.cursor };
    },
    ackInbox: async (targetId, ids) => {
      await callService(transport, MEMBRANE_SERVICE, 'ack-inbox', { targetId, ids });
    },
  };
}
