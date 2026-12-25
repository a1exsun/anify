// Everything here is made up: no UE, no measured frame rate. It exists to exercise the real protocol end to end.
import {connectGame} from '../src/game-port.ts';
import {CATALOG} from '../src/protocol.ts';
import type {Entry, ParamId, Values} from '../src/protocol.ts';
import {createScaledLight} from './light.ts';

// model.character is left out on purpose, to show a capability the build does not offer.
const initial = {
  'light.exposure': 0, 'light.keyScale': 1, 'light.ambientScale': 1, 'light.bloom': .6,
  'shader.keyCameraBlend': .12, 'shader.shadowTintScale': 1, 'shader.hairSpecScale': 1,
  'model.contactShadow': true, 'run.quality': 1, 'run.maxFps': 60, 'run.screenPercent': 75,
};
type Settings = typeof initial;
const values: Settings = {...initial};
// Moving through the room changes the base light, as a game does. The overlay's multipliers sit on top of it.
const lights = {
  'light.keyScale': createScaledLight(position => .8 + .3 * position),
  'light.ambientScale': createScaledLight(position => .9 - .2 * position),
};
const readBack = () => ({...values, ...Object.fromEntries(Object.entries(lights).map(([id, light]) => [id, light.read()]))}) as Settings;
const PRESET_PERCENT = [60, 75, 100];
const LATENCY_MS = 60;

let stalled = false;
const applied = (change: () => void) => new Promise<Values>((resolve, reject) => {
  setTimeout(() => {
    if (stalled) return reject(new Error('模拟失联'));
    change();
    for (const id of ['light.keyScale', 'light.ambientScale'] as const) lights[id].setScale(values[id]);
    showInput();
    resolve(readBack());
  }, LATENCY_MS);
});

const game = connectGame({
  origins: [Object.assign(new URL(location.origin), {port: String(Number(location.port) - 1)}).origin],
  build: 'development',
  source: 'simulated',
  adapter: {
    describe: async () => Object.entries(readBack()).map(([id, value]) => {
      const entry: Entry = CATALOG[id as ParamId];
      return {id, value, initial: initial[id as keyof Settings],
        ...(entry.kind === 'range' && {min: entry.min, max: id === 'run.screenPercent' ? 100 : entry.max}),
        ...(entry.kind === 'choice' && {options: entry.options.map(([value]) => value)})};
    }),
    apply: (id, value) => applied(() => {
      Object.assign(values, {[id]: value});
      if (id === 'run.quality') values['run.screenPercent'] = PRESET_PERCENT[Number(value)]!;
    }),
    reset: id => applied(() => Object.assign(values, id === null ? initial : {[id]: initial[id as keyof Settings]})),
  },
});

// Synthetic frame times from a formula. Never requestAnimationFrame deltas: those would be the browser's.
let frame = 0;
setInterval(() => {
  if (stalled) return;
  const cost = 5 + 9 * (values['run.screenPercent'] / 100) ** 2;
  const target = Math.max(cost, values['run.maxFps'] ? 1000 / values['run.maxFps'] : 0);
  const frameMs = Array.from({length: Math.round(250 / target)}, () => {
    frame++;
    return target + Math.sin(frame * .7) * .5 + (frame % 97 === 0 ? 14 : 0);
  });
  game.metrics(frame, frameMs);
}, 250);

const stall = document.querySelector<HTMLButtonElement>('#stall')!;
stall.onclick = () => {
  stalled = !stalled;
  stall.textContent = stalled ? '恢复连接' : '模拟失联';
};

const canvas = document.querySelector('canvas')!, input = document.querySelector('#input')!;
const seen = {gestures: 0, keys: 0};
let turn = 0, last: number | undefined;
const showInput = () => {
  Object.assign(document.body.dataset, seen, {turn, keyLight: lights['light.keyScale'].output()});
  input.textContent = `游戏收到：手势 ${seen.gestures} · 按键 ${seen.keys}`;
};
canvas.addEventListener('pointerdown', event => {
  canvas.setPointerCapture(event.pointerId);
  last = event.clientX;
  seen.gestures++;
  showInput();
});
canvas.addEventListener('pointermove', event => {
  if (last === undefined) return;
  turn = Math.max(-1, Math.min(1, turn + (event.clientX - last) / 300));
  last = event.clientX;
  for (const light of Object.values(lights)) light.move(turn);
  showInput();
});
for (const type of ['pointerup', 'pointercancel'] as const) canvas.addEventListener(type, () => { last = undefined; });
window.addEventListener('keydown', () => { seen.keys++; showInput(); });
showInput();

function draw() {
  const g = canvas.getContext('2d')!;
  const scale = devicePixelRatio, w = canvas.clientWidth, h = canvas.clientHeight;
  if (canvas.width !== Math.round(w * scale) || canvas.height !== Math.round(h * scale)) {
    canvas.width = Math.round(w * scale);
    canvas.height = Math.round(h * scale);
  }
  g.setTransform(scale, 0, 0, scale, 0, 0);
  const key = lights['light.keyScale'].output(), ambient = lights['light.ambientScale'].output();
  g.filter = `brightness(${2 ** (values['light.exposure'] / 2)})`;
  const lit = (r: number, m: number, b: number, light: number) => `rgb(${[r, m, b].map(c => Math.min(255, c * light))})`;
  const floor = h * .72, cx = w / 2 - turn * 40;
  g.fillStyle = lit(66, 84, 96, .4 + .6 * ambient);
  g.fillRect(0, 0, w, h);
  g.fillStyle = lit(92, 76, 64, .4 + .6 * ambient);
  g.fillRect(0, floor, w, h - floor);

  const wx = w * .5 - turn * 90, ww = Math.min(w * .62, 420), wy = h * .2, wh = h * .34;
  g.save();
  g.shadowColor = '#ffe9bd';
  g.shadowBlur = 60 * values['light.bloom'];
  g.fillStyle = lit(236, 205, 158, .3 + .7 * key);
  g.fillRect(wx - ww / 2, wy, ww, wh);
  g.restore();
  g.fillStyle = lit(50, 62, 70, .5 + .5 * ambient);
  for (const part of [-.5, 0, .5]) g.fillRect(wx + part * ww - 3, wy, 6, wh);
  g.fillRect(wx - ww / 2, wy + wh / 2 - 3, ww, 6);

  const s = Math.min(h * .4, w * .9) / 300, side = values['shader.keyCameraBlend'] * 60 - 30;
  g.translate(cx, floor + 40);
  g.scale(s, s);
  if (values['model.contactShadow']) {
    g.fillStyle = '#0007';
    g.beginPath(); g.ellipse(0, 0, 70, 14, 0, 0, 7); g.fill();
  }
  const body = g.createLinearGradient(side - 40, 0, side + 60, 0);
  body.addColorStop(0, lit(238, 236, 240, .45 + .5 * key));
  body.addColorStop(1, lit(150, 146, 176, .75 * values['shader.shadowTintScale']));
  g.fillStyle = body;
  g.beginPath(); g.moveTo(-22, -190); g.lineTo(22, -190); g.lineTo(62, -50); g.lineTo(-62, -50); g.fill();
  g.fillRect(-20, -52, 14, 50); g.fillRect(6, -52, 14, 50);
  g.fillStyle = lit(196, 178, 210, .5 + .5 * key);
  g.beginPath(); g.ellipse(0, -205, 46, 60, 0, 0, 7); g.fill();
  g.fillStyle = lit(250, 226, 214, .5 + .45 * key);
  g.beginPath(); g.ellipse(0, -212, 27, 32, 0, 0, 7); g.fill();
  g.fillStyle = lit(196, 178, 210, .5 + .5 * key);
  g.beginPath(); g.ellipse(0, -238, 34, 20, 0, 0, 7); g.fill();
  g.strokeStyle = `rgba(255,255,255,${.6 * values['shader.hairSpecScale']})`;
  g.lineWidth = 5;
  g.beginPath(); g.arc(0, -222, 32, -2.3, -.9); g.stroke();
  requestAnimationFrame(draw);
}
draw();
