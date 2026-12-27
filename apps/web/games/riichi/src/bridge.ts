import type { Language } from "./language.ts";

/**
 * Connect to the hosting page. Standalone pages start at once; embedded ones wait for the host.
 * Exit is only a request: the host confirms it, pauses or resumes the game, and removes the frame itself.
 */
export function connect({ onStart, onPause }: { onStart: (language: Language) => void; onPause: (paused: boolean) => void }) {
  if (window.parent === window) {
    onStart("zh");
    return { embedded: false, requestExit() {} };
  }
  const { port1, port2 } = new MessageChannel();
  let started = false;
  port1.onmessage = ({ data }: MessageEvent<{ type?: unknown; v?: unknown; language?: unknown } | null>) => {
    if (!data || data.v !== 1) return;
    if (data.type === "anify.game.start" && !started) {
      started = true;
      onStart(data.language === "en" ? "en" : "zh");
    } else if (data.type === "anify.game.pause") onPause(true);
    else if (data.type === "anify.game.resume") onPause(false);
  };
  window.parent.postMessage({ type: "anify.game.ready", v: 1 }, "*", [port2]);
  return {
    embedded: true,
    requestExit() { if (started) port1.postMessage({ type: "anify.game.exit", v: 1 }); },
  };
}
