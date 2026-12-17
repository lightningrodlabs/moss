import type { AsrServiceEvent, AsrSessionOptions } from '@theweave/api';

import type { ServiceCaller, ServiceHost } from '../services/types';
import {
  asrCloseSession,
  asrGetCapabilities,
  asrOpenSession,
  asrPushAudio,
  asrStatus,
  asrWarmUp,
  type AsrIpcEvent,
  type AsrIpcHandlerContext,
} from './ipcHandlers';

/**
 * The ASR session handlers keep their own owner bookkeeping. The service
 * registry owns sessions per frame, so the host uses one owner for all.
 */
const REGISTRY_OWNER = 0;

export interface AsrServiceHostDeps {
  handlers: Omit<AsrIpcHandlerContext, 'emitEvent' | 'isOwnerAlive'>;
  emitToSession(sessionId: string, event: AsrServiceEvent): void;
}

/** Local speech-to-text (whisper.cpp sidecar) as the host service `asr`. */
export function createAsrServiceHost(deps: AsrServiceHostDeps): ServiceHost {
  const ctx: AsrIpcHandlerContext = {
    ...deps.handlers,
    emitEvent: (_owner, ev) => deps.emitToSession(ev.sessionId, toServiceEvent(ev)),
  };
  return {
    id: 'asr',
    name: 'Transcription',
    egress: 'local',
    ops: {
      capabilities: { consent: 'none', callers: ['applet', 'cross-group', 'moss'] },
      status: { consent: 'none', callers: ['applet', 'cross-group', 'moss'] },
      // Warming loads the model for the tool. It never asks: a tool earns it by
      // having opened a session the person approved, so an idle tool cannot keep
      // the model loaded on a machine whose person never agreed to transcription.
      'warm-up': { consent: 'grant', requireExistingGrant: true },
      'open-session': { consent: 'grant', session: 'opens', parse: parseSessionOptions },
      'push-audio': { consent: 'grant', session: 'uses', parse: parsePushAudio },
      'close-session': { consent: 'grant', session: 'closes', parse: parseSessionRef },
    },
    consentPrompt: (caller: ServiceCaller) => ({
      title: 'Allow local transcription?',
      message: `${caller.kind === 'moss' ? 'Moss' : caller.name} wants to transcribe audio locally`,
      detail:
        'Moss will run the on-device speech-to-text model for this tool. ' +
        'Audio stays on this device and is never sent to an external service. ' +
        'You can revoke this permission later from Settings → Services → Transcription.',
    }),
    handle: async (op, args, call) => {
      switch (op) {
        case 'capabilities': {
          const caps = await asrGetCapabilities(ctx);
          // `available` answers "can openSession work right now?", so the
          // switch folds into it. The other fields still say what is
          // configured, so a tool can tell the person to enable Transcription.
          return call.enabled ? caps : { asr: { ...caps.asr, available: false } };
        }
        case 'status':
          return { status: call.enabled ? await asrStatus(ctx) : 'idle' };
        case 'warm-up':
          await asrWarmUp(ctx);
          return undefined;
        case 'open-session':
          return asrOpenSession(ctx, REGISTRY_OWNER, args as AsrSessionOptions);
        case 'push-audio':
          await asrPushAudio(ctx, REGISTRY_OWNER, args as PushAudioArgs);
          return undefined;
        case 'close-session':
          await asrCloseSession(ctx, REGISTRY_OWNER, args as { sessionId: string });
          return undefined;
        default:
          throw new Error(`Unknown asr operation ${op}`);
      }
    },
    closeSession: async (sessionId, reason) => {
      deps.emitToSession(sessionId, { kind: 'error', error: reason });
      await asrCloseSession(ctx, REGISTRY_OWNER, { sessionId });
    },
  };
}

function toServiceEvent(ev: AsrIpcEvent): AsrServiceEvent {
  if (ev.eventType === 'final') {
    const { sessionId: _s, eventType: _e, ...final } = ev;
    return { kind: 'final', ...final };
  }
  return { kind: 'error', error: ev.error };
}

interface PushAudioArgs {
  sessionId: string;
  pcm: Uint8Array;
  endOfUtterance?: boolean;
}

const OPTION_TYPES: Record<keyof AsrSessionOptions, 'string' | 'number' | 'boolean' | 'channels'> =
  {
    language: 'string',
    sampleRate: 'number',
    channels: 'channels',
    maxBufferMs: 'number',
    vad: 'boolean',
    vadSilenceRms: 'number',
    vadSilenceMs: 'number',
  };

export function parseSessionOptions(args: unknown): AsrSessionOptions {
  if (args === undefined) return {};
  const r = asRecord(args, 'session options');
  for (const [key, value] of Object.entries(r)) {
    const type = OPTION_TYPES[key as keyof AsrSessionOptions];
    if (!type) throw new Error(`Unknown session option ${key}`);
    if (value === undefined) continue;
    const ok = type === 'channels' ? value === 1 || value === 2 : typeof value === type;
    if (!ok) throw new Error(`Bad session option ${key}`);
  }
  return r as AsrSessionOptions;
}

export function parsePushAudio(args: unknown): PushAudioArgs {
  const r = asRecord(args, 'push-audio arguments');
  if (typeof r.sessionId !== 'string') throw new Error('push-audio needs a sessionId');
  if (!(r.pcm instanceof Uint8Array)) throw new Error('push-audio needs pcm bytes');
  if (r.endOfUtterance !== undefined && typeof r.endOfUtterance !== 'boolean') {
    throw new Error('Bad endOfUtterance');
  }
  return { sessionId: r.sessionId, pcm: r.pcm, endOfUtterance: r.endOfUtterance };
}

export function parseSessionRef(args: unknown): { sessionId: string } {
  const r = asRecord(args, 'session reference');
  if (typeof r.sessionId !== 'string') throw new Error('A sessionId is required');
  return { sessionId: r.sessionId };
}

function asRecord(v: unknown, what: string): Record<string, unknown> {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new Error(`Bad ${what}`);
  return v as Record<string, unknown>;
}
