// node scripts/check-package.ts <ordinary package dir> <test model list>. Exits 1 when any trace of the overlay was shipped.
// The list is the module that a test build passes as models. None of its names or labels may be left in the package.
// An empty list says that there are no test models yet; a missing or damaged one is an error.
import {readdirSync, readFileSync} from 'node:fs';
import {join, relative, resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {brotliDecompressSync, gunzipSync} from 'node:zlib';
import {catalogWith} from '../src/protocol.ts';
import type {Models} from '../src/protocol.ts';

const [directory, list] = process.argv.slice(2);
if (!directory || !list) throw new Error('usage: check-package.ts <dir> <test model list>');
const {default: models} = await import(pathToFileURL(resolve(list)).href) as {default: Models};
if (Object.prototype.toString.call(models) !== '[object Object]') throw new Error(`bad model list: ${list} has no plain object as its default export`);
catalogWith(models);

// Files are searched as bytes, one character each.
const bytes = (text: string, encoding: BufferEncoding) => Buffer.from(text, encoding).toString('latin1');
const escaped = (text: string) => text.replace(/[^\x20-\x7e]/g, c => '\\u' + c.charCodeAt(0).toString(16).padStart(4, '0'));
type Trace = [mark: string, has: (text: string) => boolean];
const traces: Trace[] = [
  ...['anify.e2e.', 'anifyE2E', 'anify-e2e-overlay'].map((mark): Trace => [mark, text => text.includes(mark) || text.includes(bytes(mark, 'utf16le'))]),
  // A name counts only as a whole word, so that a longer name of an ordinary model does not match.
  ...Object.keys(models).map((name): Trace => [name, text => new RegExp(`(?<![\\w-])${name}(?![\\w-])`).test(text) ||
    new RegExp(`(?<![\\w-]\\0)${bytes(name, 'utf16le')}(?![\\w-])`).test(text)]),
  ...Object.values(models).map((label): Trace => {
    const quoted = JSON.stringify(label).slice(1, -1), plain = [label, quoted].flatMap(text => [bytes(text, 'utf8'), bytes(text, 'utf16le')]);
    const lower = [label, quoted].map(text => escaped(text).toLowerCase());
    return [label, text => plain.some(form => text.includes(form)) || (escaped(label) !== label && lower.some(form => text.toLowerCase().includes(form)))];
  }),
];

const files = readdirSync(directory, {recursive: true, withFileTypes: true}).filter(entry => entry.isFile());
if (!files.length) throw new Error('empty package: nothing was checked');
const found = files.map(entry => join(entry.parentPath, entry.name)).flatMap(file => {
  const raw = readFileSync(file);
  const content = file.endsWith('.br') ? brotliDecompressSync(raw) : file.endsWith('.gz') ? gunzipSync(raw) : raw;
  const text = bytes(relative(directory, file), 'utf8') + '\n' + content.toString('latin1');
  const hits = traces.filter(([, has]) => has(text)).map(([trace]) => trace);
  return hits.length ? [`${file} (${hits.join(', ')})`] : [];
});
console.log(found.length ? 'E2E overlay found in:\n' + found.join('\n') : `clean: ${files.length} files, test models checked: ${Object.keys(models).length}`);
process.exitCode = found.length ? 1 : 0;
