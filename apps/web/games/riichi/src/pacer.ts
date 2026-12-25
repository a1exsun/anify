/** The game's only timer. Pausing keeps the waiting step; resuming waits its full delay again, so nothing is skipped or rushed. */
export class Pacer {
  _job: { delay: number; run: () => void } | null = null;
  _timer: ReturnType<typeof setTimeout> | undefined;
  _paused = false;

  after(delay: number, run: () => void) {
    this.clear();
    this._job = { delay, run };
    this._arm();
  }

  setPaused(paused: boolean) {
    if (paused === this._paused) return;
    this._paused = paused;
    if (paused) {
      clearTimeout(this._timer);
      this._timer = undefined;
    } else this._arm();
  }

  clear() {
    clearTimeout(this._timer);
    this._timer = undefined;
    this._job = null;
  }

  _arm() {
    if (this._paused || !this._job) return;
    const { delay, run } = this._job;
    this._timer = setTimeout(() => {
      this.clear();
      run();
    }, delay);
  }
}
