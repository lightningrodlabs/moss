/**
 * How long to wait before refreshing again for a version that the last
 * refresh did not reach, for example because the record had not yet
 * arrived through the network.
 */
export const META_REFRESH_RETRY_MS = 30_000;

/**
 * Tracks the newest group metadata record that this node knows of, and
 * decides when a peer's newer version is a reason to refresh. Refreshes run
 * one at a time, and a version that a refresh did not reach is retried only
 * after META_REFRESH_RETRY_MS, so that pings from many peers cause few
 * zome calls.
 */
export class MetaVersionTracker {
  /** Newest record timestamp seen, in microseconds; 0 when none. */
  version = 0;

  private inFlight = false;
  private lastTarget = 0;
  private lastAttemptAt = 0;

  observe(timestamp: number): void {
    if (timestamp > this.version) this.version = timestamp;
  }

  shouldRefresh(peerVersion: number | undefined, now: number): boolean {
    if (peerVersion === undefined || peerVersion <= this.version) return false;
    if (this.inFlight) return false;
    if (peerVersion > this.lastTarget) return true;
    return now - this.lastAttemptAt >= META_REFRESH_RETRY_MS;
  }

  refreshStarted(target: number, now: number): void {
    this.inFlight = true;
    this.lastTarget = Math.max(this.lastTarget, target);
    this.lastAttemptAt = now;
  }

  refreshFinished(): void {
    this.inFlight = false;
  }
}
