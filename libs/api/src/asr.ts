// Public ASR (speech-to-text) surface exposed to applets via
// WeaveClient.localModels.asr. It is the typed facade of the host service
// `asr` (see services.ts): every method is a service call, and transcripts
// arrive as service events for the session.

import {
  callService,
  isRecord,
  serviceEventsFor,
  type ServiceTransport,
  type UnsubscribeFn,
} from './services.js';
import type {
  AsrFinalEvent,
  AsrHostStatus,
  AsrSessionOptions,
  LocalAsrCapabilities,
  LocalModelCapabilities,
} from './types.js';

// Re-export the wire-protocol types so consumers can import everything
// from a single namespace.
export type {
  AsrFinalEvent,
  AsrHostStatus,
  AsrSessionOptions,
  LocalAsrCapabilities,
  LocalModelCapabilities,
} from './types.js';

export interface AsrPartialEvent {
  text: string;
  tStart: number;
  tEnd: number;
}

export interface AsrSession {
  /**
   * Push a PCM16 chunk. Pass `endOfUtterance: true` if you have your
   * own VAD and know an utterance just ended; otherwise let Moss
   * decide when to commit (it force-flushes after a buffered window).
   * Resolves once the host has accepted the audio; the final for a
   * commit arrives later on onFinal, never before this resolves.
   */
  pushAudio(pcm16: Int16Array, endOfUtterance?: boolean): Promise<void>;

  /**
   * Subscribe to committed transcripts. Returns an unsubscribe
   * function. Multiple subscribers are fine; each gets every event.
   */
  onFinal(callback: (event: AsrFinalEvent) => void): UnsubscribeFn;

  /**
   * Subscribe to in-progress transcripts. **Not emitted in v1** —
   * whisper.cpp's batch shape and the cost of per-window encoder
   * passes mean Moss currently only emits finals. Returning a no-op
   * unsubscribe lets caller code be written for the future without
   * breaking when partials are eventually wired.
   */
  onPartial(callback: (event: AsrPartialEvent) => void): UnsubscribeFn;

  /**
   * Subscribe to session-level errors (model load failure, sidecar
   * crash, malformed audio, etc). The session is closed by Moss after
   * an error fires; callers should treat the error as terminal.
   */
  onError(callback: (error: Error) => void): UnsubscribeFn;

  /**
   * Close the session. Commits any pending audio and delivers the
   * resulting finals to onFinal subscribers before resolving, then
   * releases the broker reference (which may then idle-unload the
   * model). Keep onFinal subscribed until close() resolves if the last
   * utterance matters. Idempotent.
   */
  close(): Promise<void>;

  /** Stable id for diagnostics. Set after openSession() returns. */
  readonly sessionId: string;
}

export interface AsrApi {
  openSession(opts?: AsrSessionOptions): Promise<AsrSession>;
  /**
   * Bring the speech model up before it is needed, so a later
   * openSession() does not pay the cold start. Resolves once the model
   * is serving; safe to call without awaiting. Requires Transcription to be
   * enabled in Moss and the user's consent for this Tool, which a prior
   * openSession() asked for; call it when the user turns transcription on,
   * not when the Tool loads.
   */
  warmUp(): Promise<void>;
  /** Whether the model is down, coming up, or serving right now. */
  status(): Promise<AsrHostStatus>;
}

export interface LocalModelsApi {
  /**
   * Introspect what's wired up on the host. Tools should call this
   * before offering model-dependent UI; `capabilities().asr.available`
   * will be false if the host is present but has no model configured.
   */
  capabilities(): Promise<LocalModelCapabilities>;
  /** Speech-to-text. May throw if the host has no model configured. */
  asr: AsrApi;
}

/** The host service id of local speech-to-text. */
export const ASR_SERVICE = 'asr';

/** The payload of an `asr` service event. */
export type AsrServiceEvent =
  | (AsrFinalEvent & { kind: 'final' })
  | { kind: 'error'; error: string };

/** Builds `weaveClient.localModels` on a service transport. */
export function createLocalModelsApi(transport: ServiceTransport): LocalModelsApi {
  return {
    capabilities: () => fetchAsrCapabilities(transport),
    asr: {
      openSession: (opts) => openAsrSession(transport, opts),
      warmUp: async () => {
        await callService(transport, ASR_SERVICE, 'warm-up');
      },
      status: () => fetchAsrStatus(transport),
    },
  };
}

export async function openAsrSession(
  transport: ServiceTransport,
  opts?: AsrSessionOptions,
): Promise<AsrSession> {
  const reply = await callService(transport, ASR_SERVICE, 'open-session', opts ?? {});
  if (!isRecord(reply) || typeof reply.sessionId !== 'string') {
    throw new Error(`Bad asr open-session reply: ${JSON.stringify(reply)}`);
  }
  return new AppletAsrSession(transport, reply.sessionId);
}

export async function fetchAsrCapabilities(
  transport: ServiceTransport,
): Promise<LocalModelCapabilities> {
  const reply = await callService(transport, ASR_SERVICE, 'capabilities');
  const asr = isRecord(reply) ? reply.asr : undefined;
  if (
    !isRecord(asr) ||
    typeof asr.available !== 'boolean' ||
    !Array.isArray(asr.languages) ||
    !asr.languages.every((l): l is string => typeof l === 'string') ||
    typeof asr.streaming !== 'boolean' ||
    typeof asr.model !== 'string' ||
    (asr.latencyTier !== 'fast' && asr.latencyTier !== 'ok' && asr.latencyTier !== 'slow')
  ) {
    throw new Error(`Bad asr capabilities reply: ${JSON.stringify(reply)}`);
  }
  const capabilities: LocalAsrCapabilities = {
    available: asr.available,
    languages: asr.languages,
    streaming: asr.streaming,
    model: asr.model,
    latencyTier: asr.latencyTier,
  };
  return { asr: capabilities };
}

export async function fetchAsrStatus(transport: ServiceTransport): Promise<AsrHostStatus> {
  const reply = await callService(transport, ASR_SERVICE, 'status');
  const status = isRecord(reply) ? reply.status : undefined;
  if (status === 'idle' || status === 'starting' || status === 'ready') return status;
  throw new Error(`Bad asr status reply: ${JSON.stringify(reply)}`);
}

class AppletAsrSession implements AsrSession {
  private readonly finalSubs = new Set<(ev: AsrFinalEvent) => void>();
  private readonly errorSubs = new Set<(err: Error) => void>();
  private readonly unsubscribeTransport: UnsubscribeFn;
  private closed = false;

  constructor(
    private readonly transport: ServiceTransport,
    public readonly sessionId: string,
  ) {
    this.unsubscribeTransport = serviceEventsFor(transport, ASR_SERVICE, (envelope) => {
      if (envelope.sessionId === this.sessionId) this.onEvent(envelope.event as AsrServiceEvent);
    });
  }

  async pushAudio(pcm16: Int16Array, endOfUtterance: boolean = false): Promise<void> {
    if (this.closed) {
      throw new Error('AsrSession is closed');
    }
    // Send the underlying bytes; recipient reinterprets as Int16Array.
    const pcm = new Uint8Array(pcm16.buffer, pcm16.byteOffset, pcm16.byteLength);
    await callService(this.transport, ASR_SERVICE, 'push-audio', {
      sessionId: this.sessionId,
      pcm,
      endOfUtterance,
    });
  }

  onFinal(callback: (ev: AsrFinalEvent) => void): UnsubscribeFn {
    this.finalSubs.add(callback);
    return () => this.finalSubs.delete(callback);
  }

  // No-op in v1; see comment on the interface declaration above.
  onPartial(_callback: (ev: AsrPartialEvent) => void): UnsubscribeFn {
    return () => undefined;
  }

  onError(callback: (err: Error) => void): UnsubscribeFn {
    this.errorSubs.add(callback);
    return () => this.errorSubs.delete(callback);
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    // The host commits buffered audio while handling close, and those
    // finals are emitted before the close reply, so the transport stays
    // subscribed until the round-trip has completed.
    try {
      await callService(this.transport, ASR_SERVICE, 'close-session', {
        sessionId: this.sessionId,
      });
    } catch {
      // close errors are not actionable for the caller
    } finally {
      this.unsubscribeTransport();
    }
  }

  private onEvent(ev: AsrServiceEvent): void {
    if (ev.kind === 'final') {
      const final: AsrFinalEvent = {
        text: ev.text,
        tStart: ev.tStart,
        tEnd: ev.tEnd,
        confidence: ev.confidence,
        lang: ev.lang,
      };
      for (const cb of this.finalSubs) {
        try {
          cb(final);
        } catch {
          // listener errors must not break delivery to other listeners
        }
      }
    } else if (ev.kind === 'error') {
      const err = new Error(ev.error);
      for (const cb of this.errorSubs) {
        try {
          cb(err);
        } catch {
          // ditto
        }
      }
    }
  }
}
