const NEXT_REQUEST_MS = 10_000;

/** Lets a stopping container finish its turn, which is up to three requests of the Shell: restore, run and export. */
export class TurnDrain {
  private open = 0;
  private expected: "run" | "export" | null = null;
  private timer: NodeJS.Timeout | undefined;
  private finish: (() => void) | undefined;

  get stopping(): boolean {
    return this.finish !== undefined;
  }

  /** Refuses to start another turn once the container is stopping. */
  begin(request: "restore" | "run" | "export"): boolean {
    if (this.stopping && request !== "export" && request !== this.expected) return false;
    this.expect(null);
    this.open += 1;
    return true;
  }

  /** Call it before the answer ends, because the next request can arrive before this one is closed. */
  expect(next: "run" | "export" | null): void {
    clearTimeout(this.timer);
    this.expected = next;
    if (next) {
      this.timer = setTimeout(() => {
        this.expected = null;
        this.settle();
      }, NEXT_REQUEST_MS);
      this.timer.unref();
    }
  }

  end(): void {
    this.open -= 1;
    this.settle();
  }

  /** Resolves when no turn is left. Cloudflare stops the process by force only 15 minutes after its first signal. */
  drained(): Promise<void> {
    return new Promise((resolve) => {
      this.finish = resolve;
      this.settle();
    });
  }

  private settle(): void {
    if (this.open === 0 && !this.expected) this.finish?.();
  }
}
