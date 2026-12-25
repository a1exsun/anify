// No backdrop-filter: blurring over a live WebGPU canvas would cost the very frames this tool measures.
export const CSS = `
:host { all: initial; position: fixed; inset: 0; z-index: 2147483000; pointer-events: none; color-scheme: dark; }
* { box-sizing: border-box; margin: 0; }
.safe { position: absolute; inset: 0;
  padding: env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left); }
.area { position: relative; height: 100%; }
.panel { --ink: #eef4f6; --dim: #a3b1b8; --line: #ffffff1c; --accent: #4fd3e6; --good: #5fd68b; --warn: #ffc24d; --bad: #ff8a80;
  position: absolute; top: 0; left: 0; pointer-events: auto; display: flex; flex-direction: column; overflow: hidden;
  color: var(--ink); background: #10181dfa; border: 1px solid var(--line); border-radius: 14px; box-shadow: 0 6px 24px #0007;
  font: 13px/1.35 system-ui, "PingFang SC", "Microsoft YaHei", sans-serif; font-variant-numeric: tabular-nums;
  -webkit-user-select: none; user-select: none; -webkit-tap-highlight-color: transparent; }
.panel.open { width: min(320px, calc(100% - 16px));
  max-height: min(440px, 56dvh, calc(100% - 16px)); }
@media (max-height: 480px) { .panel.open { max-height: calc(100% - 16px); } }
[hidden] { display: none !important; }
button, select, input { font: inherit; color: inherit; touch-action: manipulation; }
button { border: 0; background: none; cursor: pointer; }
:focus-visible { outline: 2px solid var(--accent); outline-offset: -2px; border-radius: 8px; }
.sim { padding: 3px 12px; color: #1d1400; background: repeating-linear-gradient(135deg, #ffc24d 0 10px, #f2ab22 10px 20px);
  font-weight: 700; font-size: 12px; text-align: center; }
.panel:not(.open) .sim { padding: 1px 8px; font-size: 11px; }
header { display: flex; align-items: stretch; flex: none; }
.grip { flex: 1; display: flex; align-items: center; gap: 7px; min-height: 44px; padding: 0 12px; text-align: left; white-space: nowrap;
  touch-action: none; cursor: grab; }
.grip:active { cursor: grabbing; }
.dot { flex: none; width: 8px; height: 8px; border-radius: 50%; background: var(--warn); }
[data-phase=live] .dot { background: var(--good); }
[data-phase=lost] .dot, [data-phase=rejected] .dot { background: var(--bad); border-radius: 1px; }
.fps { font-size: 18px; font-weight: 650; }
.unit, .phase { color: var(--dim); font-size: 12px; }
.phase { margin-left: auto; }
.panel:not([data-phase=live]) .phase { color: var(--ink); }
.close { flex: none; width: 44px; font-size: 18px; color: var(--dim); }
.trend { flex: none; padding: 0 12px 6px; }
.plot { position: relative; height: 44px; touch-action: none; }
.plot svg { display: block; width: 100%; height: 100%; overflow: visible; }
.plot line { stroke: var(--line); stroke-width: 1; vector-effect: non-scaling-stroke; }
.plot path { fill: none; stroke: var(--accent); stroke-width: 2; stroke-linejoin: round; vector-effect: non-scaling-stroke; }
.plot i { position: absolute; right: 0; transform: translateY(-100%); color: var(--dim); font: 10px/1.2 system-ui; }
.plot .below { transform: translateY(2px); }
.plot b { position: absolute; top: 0; bottom: 0; width: 1px; background: var(--ink); }
.caption { min-height: 17px; color: var(--dim); font-size: 12px; }
nav { flex: none; display: flex; padding: 0 8px; border-top: 1px solid var(--line); }
nav button { flex: 1; min-height: 38px; color: var(--dim); border-bottom: 2px solid transparent; }
nav button[aria-pressed=true] { color: var(--ink); border-color: var(--accent); font-weight: 600; }
.rows { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; padding: 0 4px 2px 12px; }
.row { display: grid; grid-template-columns: 1fr auto 40px; align-items: center; column-gap: 6px; padding: 2px 0; min-height: 40px; }
.row { border-top: 1px solid var(--line); }
.row.off { color: var(--dim); }
.row output { font-weight: 600; }
.row input[type=range] { grid-column: 1 / -1; width: calc(100% - 8px); height: 30px; margin: 0; accent-color: var(--accent); touch-action: pan-y; }
.row input[type=checkbox] { width: 22px; height: 22px; accent-color: var(--accent); }
.row select { height: 34px; min-width: 88px; padding: 0 6px; border: 1px solid var(--line); border-radius: 8px; background: #1c272d; }
.row :disabled { opacity: .45; cursor: not-allowed; }
.undo { height: 38px; color: var(--accent); font-size: 17px; }
.note { grid-column: 1 / -1; padding-bottom: 4px; font-size: 12px; color: var(--dim); }
.note.warn { color: var(--warn); }
.note:empty { display: none; }
footer { flex: none; border-top: 1px solid var(--line); }
footer button { width: 100%; min-height: 42px; color: var(--accent); font-weight: 600; }
footer button:disabled { color: var(--dim); cursor: not-allowed; }
`;
