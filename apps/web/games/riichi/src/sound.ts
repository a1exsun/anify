// Synthesised sound effects; no audio files.
let context: AudioContext | null = null;
let enabled = false;

type Shape = { type?: OscillatorType; gain?: number; to?: number };

function tone(freq: number, start: number, length: number, { type = "sine", gain = 0.12, to = freq }: Shape = {}) {
  if (!context) return;
  const at = context.currentTime + start;
  const osc = context.createOscillator();
  const amp = context.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  osc.frequency.exponentialRampToValueAtTime(to, at + length);
  amp.gain.setValueAtTime(gain, at);
  amp.gain.exponentialRampToValueAtTime(0.0001, at + length);
  osc.connect(amp).connect(context.destination);
  osc.start(at);
  osc.stop(at + length);
}

const EFFECTS = {
  discard() { tone(1250, 0, 0.05, { type: "triangle", to: 420, gain: 0.16 }); tone(240, 0.01, 0.07, { to: 130 }); },
  draw() { tone(820, 0, 0.04, { type: "triangle", to: 620, gain: 0.05 }); },
  call() { tone(523, 0, 0.12, { type: "triangle" }); tone(392, 0.09, 0.16, { type: "triangle" }); },
  riichi() { [392, 587, 784].forEach((f, i) => tone(f, i * 0.09, 0.3, { type: "triangle" })); },
  win() { [523, 659, 784, 1047].forEach((f, i) => tone(f, i * 0.11, 0.45, { type: "triangle" })); },
  over() { tone(330, 0, 0.3); tone(247, 0.2, 0.45); },
};

export default {
  play(name: keyof typeof EFFECTS) { if (enabled && context && context.state === "running") EFFECTS[name](); },
  pause(paused: boolean) { if (enabled && context) (paused ? context.suspend() : context.resume()).catch(() => {}); },
  /** Must run inside a user gesture. */
  toggle() {
    enabled = !enabled;
    const Context = window.AudioContext || (window as Window & { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!context && Context) context = new Context();
    if (context) (enabled ? context.resume() : context.suspend()).catch(() => {});
    return enabled;
  },
  close() { if (context) context.close().catch(() => {}); context = null; enabled = false; },
};
