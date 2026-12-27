import assert from 'node:assert/strict'
import { createRequire } from 'node:module'
import { join } from 'node:path'
import test from 'node:test'
import { readFileSync } from 'node:fs'

const { build } = createRequire(createRequire(import.meta.url).resolve('wrangler/package.json'))('esbuild')

test('the deployed Worker holds nothing of the local one', async () => {
  const main = /"main": "(.+)"/.exec(readFileSync(join(import.meta.dirname, 'wrangler.jsonc'), 'utf8'))![1]!
  const { metafile, outputFiles } = await build({ entryPoints: [join(import.meta.dirname, main)], absWorkingDir: import.meta.dirname, bundle: true, write: false, metafile: true, format: 'esm' })
  assert.deepEqual(Object.keys(metafile.inputs).sort(), ['release.json', 'scene.ts', 'session.ts'])
  assert.doesNotMatch(outputFiles[0].text, /FRAMES|FOLDER|anify\.scene\.frames/)
})
