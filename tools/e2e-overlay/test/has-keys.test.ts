// Every message and parameter carries exactly the fields in CONTRACT.md, as its own fields.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {stripTypeScriptTypes} from 'node:module';
import {test} from 'node:test';
import {message, parseCommand, parseEvent, parseHello, parseReady} from '../src/protocol.ts';

// hasKeys is private, so load the same source with one more export.
const source = stripTypeScriptTypes(readFileSync(new URL('../src/protocol.ts', import.meta.url), 'utf8'));
const {hasKeys} = await import('data:text/javascript,' + encodeURIComponent(source + '\nexport {hasKeys};')) as {hasKeys(value: unknown, keys: string[]): boolean};

const session = 'a'.repeat(32);
const range = {id: 'light.exposure', value: 0, initial: 0, min: -1, max: 1};
const choice = {id: 'run.maxFps', value: 60, initial: 60, options: [30, 60]};
const toggle = {id: 'model.contactShadow', value: true, initial: true};
const readyWith = (param: unknown) => message('ready', {session, source: 'ue', build: 'test', params: [param]});
const {params} = parseReady(readyWith(range))!;
const hidden = (object: object, key: string, value: unknown) => Object.defineProperty({...object}, key, {value, enumerable: false});
const without = (object: object, key: string) => Object.fromEntries(Object.entries(object).filter(([name]) => name !== key));

/** Everything the exact-field rule must refuse, made from one valid record. */
function impostors(valid: Record<string, unknown>): Record<string, unknown> {
  const key = Object.keys(valid).at(-1)!, bare = () => {};
  Reflect.deleteProperty(bare, 'name');
  Reflect.deleteProperty(bare, 'length'); // so that only its type gives the function away
  return {
    ...Object.fromEntries(Object.keys(valid).map(name => ['missing ' + name, without(valid, name)])),
    'extra field': {...valid, extra: 1},
    'extra undefined field': {...valid, extra: undefined},
    'extra symbol field': {...valid, [Symbol('extra')]: 1},
    'extra hidden field': hidden(valid, 'extra', 1),
    'own __proto__ field': Object.defineProperty({...valid}, '__proto__', {value: 1, enumerable: true}),
    'renamed field': {...without(valid, key), extra: valid[key]},
    'one field inherited': Object.assign(Object.create({[key]: valid[key]}), without(valid, key)),
    'inherited field hidden by an extra one': Object.assign(Object.create({[key]: valid[key]}), without(valid, key), {extra: 1}),
    'all fields inherited': Object.create(valid),
    'hidden required field': hidden(without(valid, key), key, valid[key]),
    array: Object.assign([], valid),
    function: Object.assign(() => {}, valid),
    'bare function': Object.assign(bare, valid),
  };
}

test('hasKeys itself takes records only', () => {
  assert.equal(hasKeys({a: 1, b: 2}, ['a', 'b']), true);
  assert.equal(hasKeys({b: 2, a: undefined}, ['a', 'b']), true); // order and values are not its business
  assert.equal(hasKeys({}, []), true);
  assert.equal(hasKeys(Object.assign(Object.create(null), {a: 1}), ['a']), true);
  assert.equal(hasKeys({hasOwnProperty: 1, propertyIsEnumerable: 1}, ['hasOwnProperty', 'propertyIsEnumerable']), true);
  assert.equal(hasKeys({}, ['toString']), false);
  for (const value of [null, undefined, true, 0, 1n, '', 'ab', Symbol('a'), [], () => {}]) {
    assert.equal(hasKeys(value, []), false, String(value));
  }
  assert.equal(hasKeys(['x'], ['0']), false);
  assert.equal(hasKeys([], ['length']), false);
  for (const [name, value] of Object.entries(impostors({a: 1, b: 2}))) assert.equal(hasKeys(value, ['a', 'b']), false, name);
});

const kinds: Record<string, [valid: Record<string, unknown>, parse: (data: unknown) => unknown]> = {
  hello: [message('hello', {session}), parseHello],
  ready: [readyWith(range), data => parseReady(data)],
  set: [message('set', {seq: 1, id: 'light.exposure', value: 1}), data => parseCommand(data, params)],
  reset: [message('reset', {seq: 1, id: null}), data => parseCommand(data, params)],
  state: [message('state', {seq: 0, error: null, values: {'light.exposure': 1}}), data => parseEvent(data, params)],
  metrics: [message('metrics', {frame: 1, frameMs: [16]}), data => parseEvent(data, params)],
  'range parameter': [range, param => parseReady(readyWith(param))],
  'choice parameter': [choice, param => parseReady(readyWith(param))],
  'toggle parameter': [toggle, param => parseReady(readyWith(param))],
};

for (const [kind, [valid, parse]] of Object.entries(kinds)) {
  test(`${kind} is accepted whole and refused with any field off`, () => {
    assert.ok(parse(valid));
    assert.ok(parse(structuredClone(valid))); // as it arrives through postMessage
    assert.ok(parse(Object.fromEntries(Object.entries(valid).reverse())));
    assert.ok(parse(Object.assign(Object.create(null), valid)));
    for (const [name, value] of Object.entries(impostors(valid))) assert.equal(parse(value), null, name);
    for (const value of [null, undefined, 1, 'x', [], () => {}]) assert.equal(parse(value), null, String(value));
  });
}
