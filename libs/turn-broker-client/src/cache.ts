import type { IceServersReply } from './wire.js';

/** A cached reply is replaced once less than this remains before it expires. */
export const REFRESH_BEFORE_MS = 5 * 60 * 1000;

/**
 * Holds the latest relay credentials so repeated callers share one broker request
 * and credentials are renewed before they lapse.
 */
export class IceServerCache {
  private reply: IceServersReply | undefined;
  private inFlight: Promise<IceServersReply> | undefined;
  private generation = 0;

  constructor(
    private readonly request: () => Promise<IceServersReply>,
    private readonly now: () => number,
  ) {}

  /** The cached reply while it has more than REFRESH_BEFORE_MS left; otherwise a fresh one. */
  get(): Promise<IceServersReply> {
    if (this.reply && this.reply.expiresAt - this.now() > REFRESH_BEFORE_MS) {
      return Promise.resolve(this.reply);
    }
    if (this.inFlight) return this.inFlight;
    const generation = this.generation;
    const pending = this.request().then((reply) => {
      if (generation === this.generation) this.reply = reply;
      return reply;
    });
    const tracked = pending.finally(() => {
      if (this.inFlight === tracked) this.inFlight = undefined;
    });
    this.inFlight = tracked;
    return tracked;
  }

  /** Drops the cached reply, and any request now in flight, so the next get() asks the broker. */
  clear(): void {
    this.generation++;
    this.reply = undefined;
    this.inFlight = undefined;
  }
}
