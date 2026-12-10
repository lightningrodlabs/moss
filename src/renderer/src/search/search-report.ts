import type { AppletId } from '@theweave/api';
import { ToolHostUnavailableError } from '../applets/host-timeout.js';

/**
 * How one Tool answered a search: `ok` with results, `error` when its handler threw,
 * `timeout` when it gave no answer in time, `no-host` when it had no view to ask.
 */
export type SearchOutcome = 'ok' | 'error' | 'timeout' | 'no-host';

export interface ToolSearchEntry {
  appletId: AppletId;
  toolName: string;
  outcome: SearchOutcome;
  durationMs: number;
  resultCount: number;
  /** The error text for `error` and `timeout`. */
  detail?: string;
}

/**
 * Collects, for one search filter, how each Tool answered and how long it took, so that a
 * search that misses a Tool shows which Tool and why.
 */
export class SearchReport {
  private readonly started = new Map<AppletId, { toolName: string; at: number }>();
  private readonly finished = new Map<AppletId, ToolSearchEntry>();

  constructor(
    readonly filter: string,
    private readonly expectedTools: number,
    private readonly now: () => number = () => performance.now(),
  ) {}

  start(appletId: AppletId, toolName: string): void {
    this.started.set(appletId, { toolName, at: this.now() });
  }

  finish(appletId: AppletId, outcome: SearchOutcome, resultCount: number, detail?: string): void {
    const start = this.started.get(appletId);
    if (!start || this.finished.has(appletId)) return;
    const entry: ToolSearchEntry = {
      appletId,
      toolName: start.toolName,
      outcome,
      durationMs: Math.round(this.now() - start.at),
      resultCount,
    };
    if (detail !== undefined) entry.detail = detail;
    this.finished.set(appletId, entry);
  }

  isComplete(): boolean {
    return this.finished.size >= this.expectedTools;
  }

  /** The answers so far, slowest first. */
  entries(): ToolSearchEntry[] {
    return Array.from(this.finished.values()).sort((a, b) => b.durationMs - a.durationMs);
  }
}

export function classifySearchError(error: unknown): Exclude<SearchOutcome, 'ok'> {
  if (error instanceof ToolHostUnavailableError) return 'no-host';
  if (error instanceof Error && error.message.includes('timed out after')) return 'timeout';
  return 'error';
}

export function formatSearchReport(report: SearchReport): string {
  const lines = report.entries().map((e) => {
    const line = `  ${e.toolName} (${e.appletId})  ${e.outcome}  ${e.durationMs}ms  ${e.resultCount} results`;
    return e.detail ? `${line}  ${e.detail}` : line;
  });
  return [`search "${report.filter}"`, ...lines].join('\n');
}
