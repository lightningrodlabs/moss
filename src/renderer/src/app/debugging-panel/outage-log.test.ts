import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { OutageLog } from './outage-log.js';

describe('OutageLog', () => {
  beforeEach(() => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.spyOn(console, 'info').mockImplementation(() => {});
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('logs only the first failure of an outage', () => {
    const log = new OutageLog('fetch stats');
    const first = new Error('first');
    log.failed(first);
    log.failed(new Error('second'));
    log.failed(new Error('third'));
    expect(console.error).toHaveBeenCalledTimes(1);
    expect(console.error).toHaveBeenCalledWith(expect.stringContaining('fetch stats'), first);
  });

  it('logs a new outage after a recovery', () => {
    const log = new OutageLog('fetch stats');
    log.failed(new Error('first outage'));
    log.succeeded();
    log.failed(new Error('second outage'));
    expect(console.error).toHaveBeenCalledTimes(2);
    expect(console.info).toHaveBeenCalledTimes(1);
  });

  it('stays silent while everything succeeds', () => {
    const log = new OutageLog('fetch stats');
    log.succeeded();
    log.succeeded();
    expect(console.error).not.toHaveBeenCalled();
    expect(console.info).not.toHaveBeenCalled();
  });
});
