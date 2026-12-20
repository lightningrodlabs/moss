import { describe, expect, it } from 'vitest';

import { MetaVersionTracker, META_REFRESH_RETRY_MS } from './meta-version';

describe('MetaVersionTracker', () => {
  it('keeps the newest timestamp it observes', () => {
    const t = new MetaVersionTracker();
    t.observe(5);
    t.observe(3);
    expect(t.version).toBe(5);
  });

  it('asks for a refresh when a peer knows a newer version', () => {
    const t = new MetaVersionTracker();
    t.observe(5);
    expect(t.shouldRefresh(5, 0)).toBe(false);
    expect(t.shouldRefresh(4, 0)).toBe(false);
    expect(t.shouldRefresh(undefined, 0)).toBe(false);
    expect(t.shouldRefresh(6, 0)).toBe(true);
  });

  it('refreshes once per newer version while it stays unreached', () => {
    const t = new MetaVersionTracker();
    expect(t.shouldRefresh(6, 1000)).toBe(true);
    t.refreshStarted(6, 1000);
    t.refreshFinished();
    expect(t.shouldRefresh(6, 1000 + META_REFRESH_RETRY_MS - 1)).toBe(false);
    expect(t.shouldRefresh(6, 1000 + META_REFRESH_RETRY_MS)).toBe(true);
  });

  it('refreshes at once for a version newer than the one it tried', () => {
    const t = new MetaVersionTracker();
    t.refreshStarted(6, 1000);
    t.refreshFinished();
    expect(t.shouldRefresh(7, 1001)).toBe(true);
  });

  it('runs one refresh at a time', () => {
    const t = new MetaVersionTracker();
    t.refreshStarted(6, 1000);
    expect(t.shouldRefresh(7, 1001)).toBe(false);
    t.refreshFinished();
    expect(t.shouldRefresh(7, 1001)).toBe(true);
  });

  it('stops asking once the refresh reaches the version', () => {
    const t = new MetaVersionTracker();
    t.refreshStarted(6, 1000);
    t.observe(6);
    t.refreshFinished();
    expect(t.shouldRefresh(6, 1000 + META_REFRESH_RETRY_MS)).toBe(false);
  });
});
