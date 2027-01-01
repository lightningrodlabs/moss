/**
 * Logs a repeating failure once per outage: the first failure is reported, the
 * ones that follow are not, and the next success is reported and starts over.
 *
 * For pollers, whose every tick fails while the conductor is unreachable.
 */
export class OutageLog {
  private failing = false;

  constructor(private readonly what: string) {}

  failed(error: unknown): void {
    if (this.failing) return;
    this.failing = true;
    console.error(
      `Failed to ${this.what}. Further failures are not logged until it succeeds again:`,
      error,
    );
  }

  succeeded(): void {
    if (!this.failing) return;
    this.failing = false;
    console.info(`Recovered: ${this.what}.`);
  }
}
