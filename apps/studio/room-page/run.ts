// Runs the code of the AI and tells it in which line something went wrong.
import { parse } from 'acorn'
import * as THREE from 'three'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

/** The code begins this far down in its script. The page itself is shorter, so a larger line in a stack trace is one of the code. Safari names both files alike. */
const LINES_BEFORE = 100_000

type Scope = Record<string, unknown>
declare global {
  interface Window {
    compiled?: (scope: Scope) => () => Promise<unknown>
  }
}

/** An inline script instead of `new Function`, which the policy of the page forbids. */
function compile(code: string, scope: Scope): () => Promise<unknown> {
  try {
    // First, because Safari does not say in a sandbox what is wrong with a script.
    parse(code, { ecmaVersion: 'latest', allowReturnOutsideFunction: true, allowAwaitOutsideFunction: true })
  } catch (error) {
    const { message, loc } = error as SyntaxError & { loc: { line: number } }
    throw `line ${loc.line}: SyntaxError: ${message.replace(/ \(\d+:\d+\)$/, '')}`
  }
  const script = document.createElement('script')
  // The function inside may declare the names of the scope again.
  script.textContent = `window.compiled = ({ ${Object.keys(scope).join(', ')} }) => async () => {${'\n'.repeat(LINES_BEFORE)}${code}\n}`
  document.body.append(script)
  script.remove()
  const { compiled } = window
  delete window.compiled
  if (!compiled) throw 'This browser cannot read the code. Write it with less recent syntax.'
  return compiled(scope)
}

function explain(error: unknown): string {
  if (!(error instanceof Error)) return String(error)
  const line = /:(\d{6,}):\d+/.exec(error.stack ?? '')?.[1]
  return `${line ? `line ${Number(line) - LINES_BEFORE}: ` : ''}${error.name}: ${error.message}`
}

/** What JSON can hold of a value. Of three.js objects, which are huge, only the kind and the name. */
function plain(value: unknown): unknown {
  try {
    const text = JSON.stringify(value, function (key, entry) {
      const { isObject3D, isBufferGeometry, isMaterial, isTexture, type, name } = Object(this[key])
      return isObject3D || isBufferGeometry || isMaterial || isTexture ? `${type ?? 'Texture'} "${name}"` : entry
    })
    return text === undefined ? undefined : JSON.parse(text)
  } catch {
    return String(value)
  }
}

export async function run(code: string, scope: { scene: THREE.Group; room: unknown; look: unknown }) {
  const logs: string[] = []
  const log = (...values: unknown[]) => {
    logs.push(values.map((value) => (typeof value === 'string' ? value : value instanceof Error ? explain(value) : (JSON.stringify(plain(value)) ?? 'undefined'))).join(' '))
  }
  const console = { log, info: log, debug: log, warn: log, error: log }
  let value: unknown
  let error: string | undefined
  const start = performance.now()
  try {
    value = plain(await compile(code, { THREE, RoundedBoxGeometry, mergeGeometries, console, ...scope })())
  } catch (thrown) {
    error = explain(thrown)
  }
  return { value, error, logs, ms: Math.round(performance.now() - start) }
}
