// The renderer end of host services. Each window (main and WAL) has one
// bridge. It forwards a frame's service calls to main with the caller that
// the window derived from the iframe origin, and routes the events main sends
// back: to the iframe that owns the frame key, or to a listener of Moss's own
// UI (frame keys that start with `moss:`).

import type { ParentToAppletMessage } from '@theweave/api';

/** Who calls, as main's registry expects it. Never taken from the message. */
export type ServiceCaller =
  | {
      kind: 'applet';
      appletId: string;
      name: string;
      /** The tool's groups (DNA hashes), given only for group-bound services. */
      groupIds?: string[];
    }
  | { kind: 'cross-group'; toolId: string; name: string }
  | { kind: 'moss' };

export interface ServiceCallIpcRequest {
  service: string;
  op: string;
  args?: unknown;
  callId: string;
  caller: ServiceCaller;
  frameKey: string;
}

export interface ServiceEventIpcMessage {
  frameKey: string;
  service: string;
  sessionId?: string;
  event: unknown;
}

export interface ServiceBridgeBindings {
  call(req: ServiceCallIpcRequest): Promise<unknown>;
  releaseFrame(frameKey: string): Promise<void>;
  postToFrame(frameKey: string, message: ParentToAppletMessage): void;
  newId(): string;
}

/** A frame of Moss's own UI: calls services as caller `moss` and receives its events. */
export interface MossServiceFrame {
  readonly frameKey: string;
  call(service: string, op: string, args?: unknown): Promise<unknown>;
  onEvent(listener: (event: ServiceEventIpcMessage) => void): () => void;
  /** Closes the frame's sessions in main and drops its listeners. */
  release(): Promise<void>;
}

export const MOSS_FRAME_PREFIX = 'moss:';

export class ServiceBridge {
  private readonly mossListeners = new Map<string, Set<(e: ServiceEventIpcMessage) => void>>();

  constructor(private readonly b: ServiceBridgeBindings) {}

  /** Forwards a tool frame's call. `frameKey` is the registered iframe id. */
  callFromFrame(
    caller: Exclude<ServiceCaller, { kind: 'moss' }>,
    frameKey: string | undefined,
    call: { service: string; op: string; args?: unknown },
    callId: string = this.b.newId(),
  ): Promise<unknown> {
    if (frameKey === undefined) {
      // A session or grant must belong to a frame that can later release it.
      throw new Error('The requesting iframe is not registered with the host');
    }
    return this.b.call({ ...call, callId, caller, frameKey });
  }

  mossFrame(): MossServiceFrame {
    const frameKey = `${MOSS_FRAME_PREFIX}${this.b.newId()}`;
    const listeners = new Set<(e: ServiceEventIpcMessage) => void>();
    this.mossListeners.set(frameKey, listeners);
    return {
      frameKey,
      call: (service, op, args) =>
        this.b.call({
          service,
          op,
          args,
          callId: this.b.newId(),
          caller: { kind: 'moss' },
          frameKey,
        }),
      onEvent: (listener) => {
        listeners.add(listener);
        return () => listeners.delete(listener);
      },
      release: async () => {
        this.mossListeners.delete(frameKey);
        await this.b.releaseFrame(frameKey);
      },
    };
  }

  /** The frame went away: main closes its sessions. */
  releaseFrame(frameKey: string): Promise<void> {
    return this.b.releaseFrame(frameKey);
  }

  /** An event from main for one of this window's frames. */
  deliver(message: ServiceEventIpcMessage): void {
    if (message.frameKey.startsWith(MOSS_FRAME_PREFIX)) {
      for (const listener of this.mossListeners.get(message.frameKey) ?? []) {
        try {
          listener(message);
        } catch (e) {
          console.warn('[services] Moss service listener threw', e);
        }
      }
      return;
    }
    this.b.postToFrame(message.frameKey, {
      type: 'service-event',
      service: message.service,
      sessionId: message.sessionId,
      event: message.event,
    });
  }
}
