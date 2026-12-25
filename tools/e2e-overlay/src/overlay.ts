import {fpsOf, openLink} from './link.ts';
import type {Link, LinkState} from './link.ts';
import {catalogWith, GROUPS, matches} from './protocol.ts';
import type {Entry, Models, ParamId, Value} from './protocol.ts';
import {CSS} from './style.ts';

const MARGIN = 8, TAP_SLOP = 6, KEY_MOVE = 16;
const TREND_TOP = 50; // ms at the top edge of the trend
const PHASE = {connecting: '等待 UE', live: '已连接', lost: 'UE 失联', rejected: '已拒绝'};
const NOTE = {
  pending: '等待 UE 回读…', timeout: '未确认，显示上次回读', invalid: 'UE 拒绝：超出允许范围', rate: 'UE 拒绝：操作过快',
  busy: 'UE 正在处理上一项', failed: 'UE 应用失败',
};
const EVENTS = ['pointerdown', 'pointermove', 'pointerup', 'pointercancel', 'mousedown', 'mousemove', 'mouseup', 'click', 'dblclick',
  'contextmenu', 'wheel', 'touchstart', 'touchmove', 'touchend', 'touchcancel', 'keydown', 'keyup', 'keypress'];

export interface OverlayOptions {
  gameWindow: Window;
  gameOrigin: string;
  focusTarget: HTMLElement;
  models?: Models;
  parent?: HTMLElement;
}
export type Overlay = ReturnType<typeof mountOverlay>;

const STEPS: Record<string, [number, number]> = {ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1]};

const decimals = (step: number) => (String(step).split('.')[1] ?? '').length;

function format(entry: Entry, value: Value) {
  if (entry.kind === 'range') return Number(value).toFixed(decimals(entry.step)) + entry.unit;
  if (entry.kind === 'toggle') return value ? '开' : '关';
  return entry.options.find(([known]) => known === value)?.[1] ?? String(value);
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  node.append(...children);
  return node;
}

/** One catalog entry. Built once and updated in place, so focus and a drag survive every update. */
function createRow(id: ParamId, entry: Entry, link: () => Link) {
  const {kind, label} = entry;
  const input = kind === 'choice' ? element('select', {}, element('option', {textContent: '—'})) : element('input', {type: kind === 'range' ? 'range' : 'checkbox'});
  input.id = id;
  const output = element('output');
  output.setAttribute('for', id);
  const undo = element('button', {type: 'button', className: 'undo', textContent: '↺', title: '复位'});
  undo.setAttribute('aria-label', '复位' + label);
  const note = element('small', {className: 'note', id: id + '-note'});
  input.setAttribute('aria-describedby', note.id);
  const row = element('div', {className: 'row'}, element('label', {htmlFor: id, textContent: label}),
    kind === 'range' ? output : input, undo, ...(kind === 'range' ? [input] : []), note);
  row.dataset.group = entry.group;

  input.addEventListener(kind === 'range' ? 'input' : 'change', () => {
    link().set(id, entry.kind === 'choice' ? entry.options.find(([value]) => String(value) === input.value)![0]
      : input instanceof HTMLInputElement && kind === 'toggle' ? input.checked : Number(input.value));
  });
  undo.addEventListener('click', () => {
    link().reset(id);
    input.focus();
  });

  let declared: object | undefined;
  return {row, update({phase, params}: LinkState) {
    const param = params.get(id);
    const live = phase === 'live' && !!param;
    row.classList.toggle('off', !live);
    input.disabled = !live;
    undo.disabled = !live || (param.status !== 'pending' && matches(id, param.value, param.initial));
    note.className = 'note';
    if (!param) {
      note.textContent = params.size ? '当前 UE 构建未接入' : '';
      output.textContent = '—';
      return;
    }
    if (declared !== param) {
      declared = param;
      if (entry.kind === 'range') Object.assign(input, {min: param.min, max: param.max, step: entry.step});
      if (entry.kind === 'choice') {
        input.replaceChildren(...entry.options.map(([value, text]) =>
          element('option', {value: String(value), textContent: text, disabled: !param.options!.includes(value)})));
      }
    }
    const shown = param.status === 'pending' ? param.requested : param.value;
    if (input instanceof HTMLInputElement && kind === 'toggle') input.checked = shown === true;
    else {
      if (input instanceof HTMLSelectElement && !Array.from(input.options).some(option => option.value === String(shown))) {
        input.append(element('option', {value: String(shown), textContent: `${shown}（当前）`, disabled: true}));
      }
      input.value = String(shown);
    }
    output.textContent = format(entry, param.value);
    note.textContent = param.status === 'mismatch'
      ? `请求 ${format(entry, param.requested)}，UE 回读 ${format(entry, param.value)}` : NOTE[param.status as keyof typeof NOTE] ?? '';
    note.classList.toggle('warn', !!note.textContent && param.status !== 'pending');
  }};
}

function createTrend() {
  const plot = element('div', {className: 'plot'});
  const y = (ms: number) => 100 - Math.min(ms, TREND_TOP) / TREND_TOP * 100;
  plot.innerHTML = `<svg viewBox="0 0 119 100" preserveAspectRatio="none" aria-hidden="true">
    <line x1="0" x2="119" y1="${y(1000 / 60)}" y2="${y(1000 / 60)}"/><line x1="0" x2="119" y1="${y(1000 / 30)}" y2="${y(1000 / 30)}"/>
    <path/></svg><i class="below">16.7 ms</i><i>33.3 ms</i><b hidden></b>`;
  // Set from script: a strict style-src would block style attributes.
  plot.querySelectorAll('i').forEach((label, i) => { label.style.top = y(1000 / (i ? 30 : 60)) + '%'; });
  const path = plot.querySelector('path')!, cursor = plot.querySelector('b')!;
  const caption = element('div', {className: 'caption'});
  let samples: number[] = [], at: number | null = null;

  function describe() {
    cursor.hidden = at === null || !samples.length;
    if (!samples.length) caption.textContent = '无 UE 帧时间';
    else if (at !== null) {
      const back = Math.min(samples.length - 1, Math.round((1 - at) * 119));
      cursor.style.left = (1 - back / 119) * 100 + '%';
      caption.textContent = `${back ? back + ' 帧前' : '最新帧'} · ${samples.at(-1 - back)!.toFixed(1)} ms`;
    } else {
      const sorted = samples.toSorted((a, b) => a - b);
      const mean = samples.reduce((a, b) => a + b) / samples.length;
      caption.textContent = `平均 ${mean.toFixed(1)} · P95 ${sorted[Math.ceil(sorted.length * .95) - 1]!.toFixed(1)} · 最慢 ${sorted.at(-1)!.toFixed(1)} ms`;
    }
  }
  const scrub = (event: PointerEvent) => {
    const {left, width} = plot.getBoundingClientRect();
    at = Math.min(1, Math.max(0, (event.clientX - left) / width));
    describe();
  };
  plot.addEventListener('pointerdown', scrub);
  plot.addEventListener('pointermove', scrub);
  for (const type of ['pointerleave', 'pointercancel'] as const) plot.addEventListener(type, () => { at = null; describe(); });

  return {node: element('section', {className: 'trend', ariaLabel: 'UE 帧时间趋势'}, plot, caption), update(frameMs: number[]) {
    samples = frameMs;
    path.setAttribute('d', samples.map((ms, i) => `${i ? 'L' : 'M'}${120 - samples.length + i} ${y(ms).toFixed(1)}`).join(''));
    describe();
  }};
}

/**
 * Mounts the overlay above a UE canvas or iframe.
 * gameWindow and gameOrigin name the only page allowed to answer; focusTarget takes the keyboard back on collapse.
 * models is this end's own list of further models; see CONTRACT.md.
 */
export function mountOverlay({gameWindow, gameOrigin, focusTarget, models, parent = document.body}: OverlayOptions) {
  const catalog = catalogWith(models);
  const host = document.createElement('anify-e2e-overlay');
  const root = host.attachShadow({mode: 'open'});
  const sheet = new CSSStyleSheet();
  sheet.replaceSync(CSS);
  root.adoptedStyleSheets = [sheet];

  const sim = element('div', {className: 'sim', hidden: true});
  const fps = element('span', {className: 'fps', textContent: '—'});
  const unit = element('span', {className: 'unit'});
  const phase = element('span', {className: 'phase', role: 'status'});
  const grip = element('button', {type: 'button', className: 'grip', title: '拖动移位，轻点折叠或展开；方向键移位'},
    element('span', {className: 'dot'}), fps, unit, phase);
  const close = element('button', {type: 'button', className: 'close', textContent: '✕', ariaLabel: '折叠并返回游戏'});
  const trend = createTrend();
  const tabs = element('nav', {ariaLabel: '参数分组'});
  const rows = element('div', {className: 'rows'});
  const resetAll = element('button', {type: 'button', textContent: '全部复位'});
  const body = [trend.node, tabs, rows, element('footer', {}, resetAll)];
  const panel = element('section', {className: 'panel', ariaLabel: 'UE 悬浮调试工具'}, sim, element('header', {}, grip, close), ...body);
  const area = element('div', {className: 'area'}, panel);
  root.append(element('div', {className: 'safe'}, area));

  let link: Link | undefined, open = false, wanted = {x: Infinity, y: 0}, lastFocus: HTMLElement | undefined;
  const list = (Object.entries(catalog) as [ParamId, Entry][]).map(([id, entry]) => createRow(id, entry, () => link!));
  rows.append(...list.map(({row}) => row));

  /** Moves the panel inside the safe area. CSS alone sizes it, so the ResizeObserver below can never feed itself. */
  function place() {
    const x = Math.max(MARGIN, Math.min(wanted.x, area.clientWidth - MARGIN - panel.offsetWidth));
    const y = Math.max(MARGIN, Math.min(wanted.y, area.clientHeight - MARGIN - panel.offsetHeight));
    panel.style.transform = `translate(${x}px, ${y}px)`;
    return {x, y};
  }

  function setOpen(value: boolean) {
    open = value;
    panel.classList.toggle('open', open);
    for (const node of [close, ...body]) node.hidden = !open;
    grip.setAttribute('aria-expanded', String(open));
    if (link) render(link.state);
    place();
  }
  function collapse() {
    setOpen(false);
    focusTarget.focus();
  }

  function selectGroup(group: string) {
    for (const tab of tabs.querySelectorAll('button')) tab.setAttribute('aria-pressed', String(tab.dataset.group === group));
    for (const {row} of list) row.hidden = row.dataset.group !== group;
    rows.scrollTop = 0;
  }
  for (const [group, label] of Object.entries(GROUPS)) {
    const tab = element('button', {type: 'button', textContent: label, onclick: () => selectGroup(group)});
    tab.dataset.group = group;
    tabs.append(tab);
  }

  let drag: {id: number; dx: number; dy: number; startX: number; startY: number; moved: boolean} | undefined;
  grip.addEventListener('pointerdown', event => {
    if (event.button || drag) return;
    const {x, y} = place();
    drag = {id: event.pointerId, dx: x - event.clientX, dy: y - event.clientY, startX: event.clientX, startY: event.clientY, moved: false};
    grip.setPointerCapture(event.pointerId);
  });
  grip.addEventListener('pointermove', event => {
    if (drag?.id !== event.pointerId) return;
    drag.moved ||= Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) > TAP_SLOP;
    if (!drag.moved) return;
    wanted = {x: event.clientX + drag.dx, y: event.clientY + drag.dy};
    place();
  });
  let suppressClick = false;
  for (const type of ['pointerup', 'pointercancel'] as const) {
    grip.addEventListener(type, event => {
      if (drag?.id !== event.pointerId) return;
      if (drag.moved) wanted = place();
      suppressClick = drag.moved && type === 'pointerup';
      drag = undefined;
    });
  }
  grip.addEventListener('click', event => {
    if (suppressClick && event.detail) { // the click that ends a drag; keyboard clicks have detail 0
      suppressClick = false;
      return;
    }
    if (open) collapse();
    else setOpen(true);
  });
  grip.addEventListener('keydown', event => {
    const step = STEPS[event.key];
    if (!step) return;
    event.preventDefault();
    const {x, y} = place();
    wanted = {x: x + step[0] * KEY_MOVE, y: y + step[1] * KEY_MOVE};
    wanted = place();
  });
  close.addEventListener('click', collapse);
  resetAll.addEventListener('click', () => link!.reset());
  root.addEventListener('keydown', event => {
    if (!(event instanceof KeyboardEvent) || event.key !== 'Escape') return;
    event.preventDefault();
    collapse();
  });
  // Nothing done on the panel may reach a game that shares this page. Empty space never hits the panel at all.
  for (const type of EVENTS) host.addEventListener(type, event => event.stopPropagation(), {passive: true});

  function render(state: LinkState) {
    const live = state.phase === 'live';
    // Disabling a focused control drops the keyboard: park it on the grip and hand it back on recovery.
    const active = root.activeElement;
    if (!live && active instanceof HTMLElement && (rows.contains(active) || active === resetAll)) {
      lastFocus = active;
      grip.focus();
    }
    panel.dataset.phase = state.phase;
    const text = live && state.source === 'simulated' ? '模拟连接' : PHASE[state.phase];
    if (phase.textContent !== text) phase.textContent = text;
    unit.textContent = state.source === 'simulated' ? '模拟 FPS' : 'UE FPS';
    sim.hidden = state.source !== 'simulated';
    sim.textContent = open ? '模拟数据 · 非 UE 实测' : '模拟数据';
    const rate = fpsOf(state.frameMs);
    fps.textContent = rate === null ? '—' : open ? rate.toFixed(1) : String(Math.round(rate));
    trend.update(state.frameMs);
    for (const {update} of list) update(state);
    resetAll.disabled = !live || !state.params.size;
    if (live && lastFocus) {
      if (root.activeElement === grip) lastFocus.focus();
      lastFocus = undefined;
    }
  }

  selectGroup('light');
  parent.append(host);
  setOpen(false);
  const resize = new ResizeObserver(place);
  for (const node of [area, panel]) resize.observe(node);
  link = openLink({gameWindow, gameOrigin, catalog, onChange: render});
  render(link.state);

  return {
    /** Lets the game give the keyboard to the overlay, e.g. from its own debug key. */
    focus: () => grip.focus(),
    destroy() {
      link!.close();
      resize.disconnect();
      host.remove();
    },
  };
}
