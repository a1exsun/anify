"use strict";
/** The game's only timer. Pausing keeps the waiting step; resuming waits its full delay again, so nothing is skipped or rushed. */
class Pacer {
  constructor() {
    this._job = null;
    this._timer = null;
    this._paused = false;
  }

  after(delay, run) {
    this.clear();
    this._job = { delay, run };
    this._arm();
  }

  setPaused(paused) {
    if (paused === this._paused) return;
    this._paused = paused;
    if (paused) {
      clearTimeout(this._timer);
      this._timer = null;
    } else this._arm();
  }

  clear() {
    clearTimeout(this._timer);
    this._timer = null;
    this._job = null;
  }

  _arm() {
    if (this._paused || !this._job) return;
    this._timer = setTimeout(() => {
      const { run } = this._job;
      this.clear();
      run();
    }, this._job.delay);
  }
}

module.exports = { Pacer };
