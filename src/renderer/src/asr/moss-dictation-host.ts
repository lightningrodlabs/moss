// The DictationHost for Moss's own UI: the `asr` host service called as
// caller `moss`, and the renderer's microphone.

import type { AsrServiceEvent, AsrSessionOptions, LocalModelCapabilities } from '@theweave/api';

import type { MossServiceFrame } from '../services/service-bridge.js';
import { mossServices, serviceBridge } from '../services/singletons.js';
import type { DictationHost } from './dictation.js';
import { openMicCapture } from './mic-capture.js';

let dictationFrame: MossServiceFrame | undefined;
const listeners = new Map<string, (event: AsrServiceEvent) => void>();

/** One frame for all dictation sessions in this window; events go to the session's listener. */
function frame(): MossServiceFrame {
  if (!dictationFrame) {
    dictationFrame = serviceBridge().mossFrame();
    dictationFrame.onEvent((m) => {
      if (m.service === 'asr' && m.sessionId)
        listeners.get(m.sessionId)?.(m.event as AsrServiceEvent);
    });
  }
  return dictationFrame;
}

export function mossDictationHost(): DictationHost {
  return {
    warmUp: async () => {
      await frame().call('asr', 'warm-up');
    },
    openMic: openMicCapture,
    openSession: async (opts: AsrSessionOptions) =>
      (await frame().call('asr', 'open-session', opts)) as { sessionId: string },
    pushAudio: async (req) => {
      await frame().call('asr', 'push-audio', req);
    },
    closeSession: async (req) => {
      await frame().call('asr', 'close-session', req);
    },
    registerListener: (sessionId, listener) => listeners.set(sessionId, listener),
    unregister: (sessionId) => listeners.delete(sessionId),
  };
}

/** True when the Transcription switch is on and the host has a model. */
export async function mossDictationAvailable(localAiEnabled: boolean): Promise<boolean> {
  if (!localAiEnabled) return false;
  try {
    const caps = (await mossServices().call('asr', 'capabilities')) as LocalModelCapabilities;
    return caps.asr.available;
  } catch {
    return false;
  }
}
