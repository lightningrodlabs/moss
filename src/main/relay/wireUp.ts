import { randomBytes } from 'node:crypto';
import { ipcMain } from 'electron';
import type { WeRustHandler } from '@lightningrodlabs/we-rust-utils';
import { parseRelayConfig, type RelayConfig } from '@theweave/turn-broker-client';

import type { ServiceRegistry } from '../services/registry';
import { RelayConfigStore } from './configStore';
import { createRelayServiceHost, setGroupRelay } from './serviceHost';

/** A relay record as the renderer sends it, read from the group's metadata. */
export interface RelayConfigIpc {
  config: RelayConfig;
  /** 39-byte AgentPubKey of this person in the group. */
  agentPubKey: Uint8Array;
  groupName?: string;
}

const MAX_GROUP_NAME_LENGTH = 200;

const AGENT_PUB_KEY_LENGTH = 39;

/**
 * Registers the `relay` host and the channels through which the renderer
 * tells main each group's relay record. Tools never set a relay.
 */
export function wireUpRelay(
  services: ServiceRegistry,
  opts: {
    /** The lair-backed handler; undefined until Holochain has started. */
    rustHandler(): WeRustHandler | undefined;
    /** Dev mode: accept `http://localhost` brokers. */
    allowLocalHttp: boolean;
  },
): void {
  const configs = new RelayConfigStore();
  services.register(
    createRelayServiceHost({
      configs,
      sign: async (digest, agentPubKey) => {
        const handler = opts.rustHandler();
        if (!handler) throw new Error('Rust handler is not ready');
        return new Uint8Array(
          await handler.signZomeCall(Array.from(digest), Array.from(agentPubKey)),
        );
      },
      now: () => Date.now(),
      randomBytes: (length) => new Uint8Array(randomBytes(length)),
    }),
  );

  ipcMain.handle(
    'relay-config-set',
    (_e, mossGroupId: string, relay: RelayConfigIpc | undefined) => {
      if (typeof mossGroupId !== 'string' || mossGroupId === '') {
        throw new Error('A Moss group id is required');
      }
      if (relay === undefined || relay === null) {
        return setGroupRelay(configs, services, mossGroupId, undefined);
      }
      const config = parseRelayConfig(JSON.stringify(relay.config), {
        allowLocalHttp: opts.allowLocalHttp,
      });
      if (!config) throw new Error('The relay record is not valid');
      if (
        !(relay.agentPubKey instanceof Uint8Array) ||
        relay.agentPubKey.length !== AGENT_PUB_KEY_LENGTH
      ) {
        throw new Error('The relay record needs a 39-byte AgentPubKey');
      }
      const groupName =
        typeof relay.groupName === 'string' && relay.groupName.trim() !== ''
          ? relay.groupName.trim().slice(0, MAX_GROUP_NAME_LENGTH)
          : undefined;
      return setGroupRelay(configs, services, mossGroupId, {
        config,
        agentPubKey: new Uint8Array(relay.agentPubKey),
        ...(groupName ? { groupName } : {}),
      });
    },
  );
  ipcMain.handle('relay-config-list', () => configs.list());
}
