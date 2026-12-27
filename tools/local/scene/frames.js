// Tells Web every second how many frames the engine drew. The local scene service puts this into the page; no package holds it.
(() => {
  if (!window.GPUCanvasContext) return;
  const { web } = document.currentScript.dataset;
  let last;
  let drawnAt = 0;
  let frames = 0;
  let longest = 0;
  let since = performance.now();
  const acquire = GPUCanvasContext.prototype.getCurrentTexture;
  GPUCanvasContext.prototype.getCurrentTexture = function () {
    const texture = acquire.call(this);
    // Every call within one frame returns the same texture.
    if (this.canvas.id === 'canvas' && texture !== last) {
      const now = performance.now();
      if (last) longest = Math.max(longest, now - drawnAt);
      last = texture;
      drawnAt = now;
      frames += 1;
    }
    return texture;
  };
  setInterval(() => {
    const now = performance.now();
    // The gap that is still open counts too, so a scene that stands still shows it.
    if (last) parent.postMessage({ type: 'anify.scene.frames', fps: Math.round(frames * 1000 / (now - since)), longestMs: Math.round(Math.max(longest, now - drawnAt)) }, web);
    frames = 0;
    longest = 0;
    since = now;
  }, 1000);
})();
