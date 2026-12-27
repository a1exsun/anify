/** Calls `end` after so many seconds. Only those count in which the page is on the screen, because a phone pauses the others. Gives what stops it. */
export function countdown(seconds: number, end: () => void): () => void {
  let left = seconds;
  const clock = setInterval(() => {
    // The tests have no document.
    if (globalThis.document?.hidden || (left -= 1) > 0) return;
    stop();
    end();
  }, 1000);
  const stop = () => clearInterval(clock);
  return stop;
}
