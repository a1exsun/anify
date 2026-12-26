import type { Locator } from '@playwright/test';

/** Stops the next fade of a notice `ms` after its start, so that a test acts at that point on a machine of any speed. */
export const holdFade = (notice: Locator, ms: number) => notice.evaluateHandle((element, ms) => {
  const box = element.closest('.notice-column > *') as Partial<Element>;
  const held = new Promise<Animation>((resolve, reject) => {
    box.animate = (...of) => {
      delete box.animate;
      const fade = box.animate!(...of);
      // Motion still sets the start time after this call, which would let a stopped fade run again.
      queueMicrotask(() => {
        const end = Number(fade.effect!.getComputedTiming().endTime);
        if (end <= ms) return reject(new Error(`The notice is gone after ${end} ms, before the ${ms} ms of this test.`));
        fade.pause();
        fade.currentTime = ms;
        resolve(fade);
      });
      return fade;
    };
  });
  return { held };
}, ms);
