// The whole contract, version 1. Both ends parse every message with these functions; see CONTRACT.md.
export const PREFIX = 'anify.e2e.';
export const BUILDS = ['development', 'test'];
const SOURCES = ['ue', 'simulated'];
const ERRORS = ['invalid', 'rate', 'busy', 'failed'];
const SESSION = /^[0-9a-f]{32}$/;
const MAX_SAMPLES = 240;

const range = (group, label, min, max, step, unit = '') => ({kind: 'range', group, label, min, max, step, unit});
const choice = (group, label, options) => ({kind: 'choice', group, label, options});
const toggle = (group, label) => ({kind: 'toggle', group, label});

export const GROUPS = {light: '光影', shader: 'Shader', model: '模型', run: '运行'};

/** The only things that can ever be changed. There is no generic console, path or property access. */
export const CATALOG = {
  'light.exposure': range('light', '曝光补偿', -2, 2, .1, ' EV'),
  'light.keyScale': range('light', '主光强度', 0, 2, .05, '×'),
  'light.ambientScale': range('light', '环境光强度', 0, 2, .05, '×'),
  'light.bloom': range('light', '泛光强度', 0, 2, .05),
  'shader.keyCameraBlend': range('shader', '主光随镜头', 0, 1, .01),
  'shader.shadowTintScale': range('shader', '阴影着色', .5, 1.5, .05, '×'),
  'shader.hairSpecScale': range('shader', '头发高光', 0, 1.5, .05, '×'),
  'model.character': choice('model', '角色模型', [['default', '默认角色']]),
  'model.contactShadow': toggle('model', '脚底接触阴影'),
  'run.quality': choice('run', '画质档位', [[0, '低'], [1, '中'], [2, '高']]),
  'run.maxFps': choice('run', '帧率上限', [[0, '不限'], [30, '30'], [60, '60'], [120, '120']]),
  'run.screenPercent': range('run', '渲染比例', 50, 200, 5, '%'),
};

/**
 * CATALOG plus the models a test build names itself, as {name: label}. Each end builds its own list from its own
 * configuration, copied once, so nothing the other end sends can add to it.
 */
export function catalogWith(models = {}) {
  const character = CATALOG['model.character'], more = Object.entries(models);
  if (!more.every(([name, label]) => /^[a-z0-9][a-z0-9-]{0,31}$/.test(name) && typeof label === 'string' && label &&
      !character.options.some(([known]) => known === name))) throw new Error('E2E overlay: bad model list');
  return {...CATALOG, 'model.character': {...character, options: [...character.options, ...more]}};
}

/** True for a record whose own fields are exactly these. ownKeys counts an array's hidden length, so arrays never pass. */
function hasKeys(value, keys) {
  return typeof value === 'object' && value !== null && Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.prototype.propertyIsEnumerable.call(value, key)); // own only, and kept by {...value}
}
const isMessage = (data, kind, keys) =>
  data?.type === PREFIX + kind && data.v === 1 && hasKeys(data, ['type', 'v', ...keys]);
const isSeq = value => Number.isSafeInteger(value) && value >= 0;

export const message = (kind, body) => ({type: PREFIX + kind, v: 1, ...body});

/** A value UE may report. A number can lie outside the adjustable range, e.g. a 90 fps cap set elsewhere; a name cannot. */
function isReading(entry, value) {
  if (entry.kind === 'range') return Number.isFinite(value);
  if (entry.kind === 'toggle') return typeof value === 'boolean';
  return typeof entry.options[0][0] === 'number' ? Number.isFinite(value)
    : entry.options.some(([known]) => known === value);
}

/** A value the overlay may request, within the limits this build declared. */
export function isAllowed(param, value) {
  const {kind} = CATALOG[param.id];
  if (kind === 'range') return Number.isFinite(value) && value >= param.min && value <= param.max;
  return kind === 'toggle' ? typeof value === 'boolean' : param.options.includes(value);
}

export function matches(id, a, b) {
  const {kind, step} = CATALOG[id];
  return kind === 'range' ? Math.abs(a - b) <= step / 2 : a === b;
}

function parseParams(list, catalog) {
  if (!Array.isArray(list)) return null;
  const params = new Map();
  for (const param of list) {
    const id = param?.id;
    if (typeof id !== 'string' || !Object.hasOwn(catalog, id) || params.has(id)) return null;
    const entry = catalog[id];
    const limits = {range: ['min', 'max'], choice: ['options'], toggle: []}[entry.kind];
    if (!hasKeys(param, ['id', 'value', 'initial', ...limits]) ||
        !isReading(entry, param.value) || !isReading(entry, param.initial)) return null;
    if (entry.kind === 'range' && !(Number.isFinite(param.min) && Number.isFinite(param.max) &&
        param.min >= entry.min && param.max <= entry.max && param.min < param.max)) return null;
    if (entry.kind === 'choice' && !(Array.isArray(param.options) && param.options.length &&
        param.options.every(value => entry.options.some(([known]) => known === value)))) return null;
    params.set(id, {...param});
  }
  return params;
}

export const parseHello = data =>
  isMessage(data, 'hello', ['session']) && typeof data.session === 'string' && SESSION.test(data.session)
    ? data.session : null;

/** Returns {source, build, params}, or null when any part is off contract. */
export function parseReady(data, catalog = CATALOG) {
  if (!isMessage(data, 'ready', ['session', 'source', 'build', 'params']) ||
      !SOURCES.includes(data.source) || !BUILDS.includes(data.build)) return null;
  const params = parseParams(data.params, catalog);
  return params && {source: data.source, build: data.build, params};
}

/** Returns {kind, seq, id, value?}, or null. A reset with id null means everything. */
export function parseCommand(data, params) {
  if (isMessage(data, 'set', ['seq', 'id', 'value'])) {
    const param = params.get(data.id);
    return isSeq(data.seq) && param && isAllowed(param, data.value)
      ? {kind: 'set', seq: data.seq, id: data.id, value: data.value} : null;
  }
  return isMessage(data, 'reset', ['seq', 'id']) && isSeq(data.seq) && (data.id === null || params.has(data.id))
    ? {kind: 'reset', seq: data.seq, id: data.id} : null;
}

/** Returns a state or metrics event, or null. */
export function parseEvent(data, params, catalog = CATALOG) {
  if (isMessage(data, 'state', ['seq', 'error', 'values'])) {
    const {seq, error, values} = data;
    return isSeq(seq) && (error === null || ERRORS.includes(error)) && typeof values === 'object' && values !== null &&
      Object.entries(values).every(([id, value]) => params.has(id) && isReading(catalog[id], value))
      ? {kind: 'state', seq, error, values} : null;
  }
  return isMessage(data, 'metrics', ['frame', 'frameMs']) && isSeq(data.frame) &&
    Array.isArray(data.frameMs) && data.frameMs.length > 0 && data.frameMs.length <= MAX_SAMPLES &&
    data.frameMs.every(ms => Number.isFinite(ms) && ms > 0)
    ? {kind: 'metrics', frame: data.frame, frameMs: data.frameMs} : null;
}
