import type { AudioSourceRequestOutcome } from '@theweave/moss-types';

import type { ServiceHost } from './services/types';

export interface AudioSourcesServiceDeps {
  request(req: {
    requestId: string;
    toolName: string;
    targetId: number;
  }): Promise<AudioSourceRequestOutcome>;
  /** Ends the window's grants when its page goes away. */
  watchSender(senderId: number): void;
}

/**
 * Audio playing on this machine, as the host service `audio-sources`. The
 * person chooses the sources in a picker on every request, so the operation
 * has consent mode `each`. The grant's port reaches the window on the
 * `audio-source-port` channel, keyed by the call id.
 */
export function createAudioSourcesServiceHost(deps: AudioSourcesServiceDeps): ServiceHost {
  return {
    id: 'audio-sources',
    name: 'Audio Sources',
    egress: 'local',
    // Every request opens the picker, which is the consent, so the switch is
    // a kill switch and starts on.
    defaultEnabled: true,
    ops: {
      request: {
        consent: 'each',
        callers: ['applet', 'cross-group'],
        disabledReply: (): AudioSourceRequestOutcome => ({ status: 'refused', reason: 'disabled' }),
      },
    },
    consentPrompt: () => {
      throw new Error('Audio Sources asks with its picker on every request');
    },
    handle: async (op, _args, ctx) => {
      if (op !== 'request') throw new Error(`Unknown audio-sources operation ${op}`);
      const caller = ctx.origin.caller;
      if (caller.kind === 'moss') throw new Error('Audio Sources is for tools');
      deps.watchSender(ctx.origin.senderId);
      return deps.request({
        requestId: ctx.callId,
        toolName: caller.name,
        targetId: ctx.origin.senderId,
      });
    },
  };
}
