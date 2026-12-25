// The whole contract, version 1. Both ends parse every message with these functions; see CONTRACT.md.
export const PREFIX = 'anify.e2e.';
export const BUILDS = ['development', 'test'] as const;
const SOURCES = ['ue', 'simulated'] as const;
const ERRORS = ['invalid', 'rate', 'busy', 'failed'] as const;
const SESSION = /^[0-9a-f]{32}$/;
const MAX_SAMPLES = 240;

export type Build = typeof BUILDS[number];
export type Source = typeof SOURCES[number];
export type ErrorCode = typeof ERRORS[number];
export type Value = number | string | boolean;
export type Values = Record<string, Value>;
/** Further models of a test build, name to label. Import it through the anify-e2e condition, see CONTRACT.md; never read it from a URL, storage or a message. */
export type Models = Readonly<Record<string, string>>;

export interface Param {
  id: string;
  value: Value;
  initial: Value;
  min?: number;
  max?: number;
  options?: Value[];
}
export interface Adapter {
  describe(): Promise<Param[]>;
  apply(id: string, value: Value): Promise<Values>;
  reset(id: string | null): Promise<Values>;
}

type Group = keyof typeof GROUPS;
interface Range {kind: 'range'; group: Group; label: string; min: number; max: number; step: number; unit: string}
interface Choice {kind: 'choice'; group: Group; label: string; options: [value: number | string, label: string][]}
interface Toggle {kind: 'toggle'; group: Group; label: string}
export type Entry = Range | Choice | Toggle;
export type ParamId = keyof typeof CATALOG;
export type Catalog = Readonly<Record<ParamId, Entry>>;
export type ReadyParam = Param & {id: ParamId};
export type Command = {kind: 'set'; seq: number; id: ParamId; value: Value} | {kind: 'reset'; seq: number; id: ParamId | null};
export type GameEvent = {kind: 'state'; seq: number; error: ErrorCode | null; values: Values} | {kind: 'metrics'; frame: number; frameMs: number[]};

const range = (group: Group, label: string, min: number, max: number, step: number, unit = ''): Range => ({kind: 'range', group, label, min, max, step, unit});
const choice = (group: Group, label: string, options: Choice['options']): Choice => ({kind: 'choice', group, label, options});
const toggle = (group: Group, label: string): Toggle => ({kind: 'toggle', group, label});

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
export function catalogWith(models: Models = {}): Catalog {
  const character = CATALOG['model.character'], more = Object.entries(models);
  if (!more.every(([name, label]) => /^[a-z0-9][a-z0-9-]{0,31}$/.test(name) && typeof label === 'string' && label &&
      !character.options.some(([known]) => known === name))) throw new Error('E2E overlay: bad model list');
  return {...CATALOG, 'model.character': {...character, options: [...character.options, ...more]}};
}

/** A field of something that may not even be an object. */
export const field = (value: unknown, key: string): unknown => (value as Record<string, unknown> | null | undefined)?.[key];
const among = <T>(list: readonly T[], value: unknown): value is T => (list as readonly unknown[]).includes(value);
const isNumber = (value: unknown): value is number => Number.isFinite(value);

/** True for a record whose own fields are exactly these. ownKeys counts an array's hidden length, so arrays never pass. */
function hasKeys(value: unknown, keys: string[]): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && Reflect.ownKeys(value).length === keys.length &&
    keys.every(key => Object.prototype.propertyIsEnumerable.call(value, key)); // own only, and kept by {...value}
}
const isMessage = (data: unknown, kind: string, keys: string[]): data is Record<string, unknown> =>
  field(data, 'type') === PREFIX + kind && field(data, 'v') === 1 && hasKeys(data, ['type', 'v', ...keys]);
const isSeq = (value: unknown): value is number => isNumber(value) && Number.isSafeInteger(value) && value >= 0;

export const message = <T extends object>(kind: string, body: T) => ({type: PREFIX + kind, v: 1, ...body});

/** A value UE may report. A number can lie outside the adjustable range, e.g. a 90 fps cap set elsewhere; a name cannot. */
function isReading(entry: Entry, value: unknown): value is Value {
  if (entry.kind === 'range') return isNumber(value);
  if (entry.kind === 'toggle') return typeof value === 'boolean';
  return typeof entry.options[0]?.[0] === 'number' ? isNumber(value)
    : entry.options.some(([known]) => known === value);
}

/** A value the overlay may request, within the limits this build declared. */
export function isAllowed(param: ReadyParam, value: unknown): value is Value {
  const {kind} = CATALOG[param.id];
  if (kind === 'range') return isNumber(value) && value >= param.min! && value <= param.max!;
  return kind === 'toggle' ? typeof value === 'boolean' : among(param.options!, value);
}

export function matches(id: ParamId, a: Value, b: Value) {
  const entry: Entry = CATALOG[id];
  return entry.kind === 'range' ? Math.abs(Number(a) - Number(b)) <= entry.step / 2 : a === b;
}

const isId = (id: unknown, catalog: Catalog): id is ParamId => typeof id === 'string' && Object.hasOwn(catalog, id);

function parseParams(list: unknown, catalog: Catalog) {
  if (!Array.isArray(list)) return null;
  const params = new Map<string, ReadyParam>();
  for (const param of list as unknown[]) {
    const id = field(param, 'id');
    if (!isId(id, catalog) || params.has(id)) return null;
    const entry = catalog[id];
    const limits = {range: ['min', 'max'], choice: ['options'], toggle: []}[entry.kind];
    if (!hasKeys(param, ['id', 'value', 'initial', ...limits]) ||
        !isReading(entry, param.value) || !isReading(entry, param.initial)) return null;
    if (entry.kind === 'range' && !(isNumber(param.min) && isNumber(param.max) &&
        param.min >= entry.min && param.max <= entry.max && param.min < param.max)) return null;
    if (entry.kind === 'choice' && !(Array.isArray(param.options) && param.options.length &&
        param.options.every(value => entry.options.some(([known]) => known === value)))) return null;
    params.set(id, {...param} as Record<string, unknown> & ReadyParam);
  }
  return params;
}

export const parseHello = (data: unknown) =>
  isMessage(data, 'hello', ['session']) && typeof data.session === 'string' && SESSION.test(data.session)
    ? data.session : null;

/** Returns {source, build, params}, or null when any part is off contract. */
export function parseReady(data: unknown, catalog: Catalog = CATALOG) {
  if (!isMessage(data, 'ready', ['session', 'source', 'build', 'params']) ||
      !among(SOURCES, data.source) || !among(BUILDS, data.build)) return null;
  const params = parseParams(data.params, catalog);
  return params && {source: data.source, build: data.build, params};
}

/** Returns {kind, seq, id, value?}, or null. A reset with id null means everything. */
export function parseCommand(data: unknown, params: ReadonlyMap<unknown, ReadyParam>): Command | null {
  if (isMessage(data, 'set', ['seq', 'id', 'value'])) {
    const param = params.get(data.id);
    return isSeq(data.seq) && param && isAllowed(param, data.value)
      ? {kind: 'set', seq: data.seq, id: param.id, value: data.value} : null;
  }
  return isMessage(data, 'reset', ['seq', 'id']) && isSeq(data.seq) && (data.id === null || params.has(data.id))
    ? {kind: 'reset', seq: data.seq, id: data.id as ParamId | null} : null;
}

/** Returns a state or metrics event, or null. */
export function parseEvent(data: unknown, params: ReadonlyMap<string, ReadyParam>, catalog: Catalog = CATALOG): GameEvent | null {
  if (isMessage(data, 'state', ['seq', 'error', 'values'])) {
    const {seq, error, values} = data;
    return isSeq(seq) && (error === null || among(ERRORS, error)) && typeof values === 'object' && values !== null &&
      Object.entries(values).every(([id, value]) => params.has(id) && isReading(catalog[id as ParamId], value))
      ? {kind: 'state', seq, error, values: values as Values} : null;
  }
  return isMessage(data, 'metrics', ['frame', 'frameMs']) && isSeq(data.frame) &&
    Array.isArray(data.frameMs) && data.frameMs.length > 0 && data.frameMs.length <= MAX_SAMPLES &&
    data.frameMs.every(ms => isNumber(ms) && ms > 0)
    ? {kind: 'metrics', frame: data.frame, frameMs: data.frameMs} : null;
}
