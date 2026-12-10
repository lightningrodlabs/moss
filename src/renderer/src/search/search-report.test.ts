import { describe, expect, it } from 'vitest';
import { hostTimeoutMessage, ToolHostUnavailableError } from '../applets/host-timeout';
import { classifySearchError, formatSearchReport, SearchReport } from './search-report';

describe('SearchReport', () => {
  it('records duration and count per tool, slowest first', () => {
    let t = 0;
    const r = new SearchReport('pilot', 2, () => t);
    r.start('a', 'Alpha');
    r.start('b', 'Beta');
    t = 50;
    r.finish('a', 'ok', 3);
    t = 400;
    r.finish('b', 'ok', 0);
    expect(r.entries().map((e) => [e.appletId, e.durationMs, e.resultCount])).toEqual([
      ['b', 400, 0],
      ['a', 50, 3],
    ]);
    expect(r.isComplete()).toBe(true);
  });

  it('is not complete until every expected tool finished', () => {
    const r = new SearchReport('pilot', 2);
    r.start('a', 'Alpha');
    r.finish('a', 'ok', 1);
    expect(r.isComplete()).toBe(false);
  });

  it('is complete at once when no tool is expected', () => {
    expect(new SearchReport('pilot', 0).isComplete()).toBe(true);
  });

  it('ignores finish for a tool that was never started', () => {
    const r = new SearchReport('pilot', 1);
    r.finish('ghost', 'ok', 9);
    expect(r.entries()).toEqual([]);
  });

  it('keeps the first finish of a tool', () => {
    let t = 0;
    const r = new SearchReport('pilot', 1, () => t);
    r.start('a', 'Alpha');
    t = 10;
    r.finish('a', 'ok', 2);
    t = 20;
    r.finish('a', 'error', 0, 'late');
    expect(r.entries()).toEqual([
      { appletId: 'a', toolName: 'Alpha', outcome: 'ok', durationMs: 10, resultCount: 2 },
    ]);
  });
});

describe('classifySearchError', () => {
  it('classifies the host timeout message as timeout', () => {
    expect(
      classifySearchError(new Error(hostTimeoutMessage('search-assets', 'a', 20000, 'reported'))),
    ).toBe('timeout');
  });

  it('classifies a tool without a host as no-host', () => {
    expect(classifySearchError(new ToolHostUnavailableError('a'))).toBe('no-host');
  });

  it('classifies anything else as error', () => {
    expect(classifySearchError(new Error('boom'))).toBe('error');
    expect(classifySearchError('string rejection')).toBe('error');
  });
});

describe('formatSearchReport', () => {
  it('formats one line per tool with name, outcome, ms and count', () => {
    let t = 0;
    const r = new SearchReport('pilot', 1, () => t);
    r.start('a', 'Alpha');
    t = 12;
    r.finish('a', 'no-host', 0);
    const text = formatSearchReport(r);
    expect(text).toContain('search "pilot"');
    expect(text).toContain('Alpha (a)  no-host  12ms  0 results');
  });

  it('adds the detail of an error', () => {
    const r = new SearchReport('pilot', 1, () => 0);
    r.start('a', 'Alpha');
    r.finish('a', 'error', 0, 'boom');
    expect(formatSearchReport(r)).toContain('Alpha (a)  error  0ms  0 results  boom');
  });
});
