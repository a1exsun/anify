// Writes NOTICES.txt of the web package: Epic's disclaimer and attribution, and the license of every third-party part in it.
// The engine ships a NOTICES.txt that names FreeType only. The texts come from the engine and the emsdk, none is typed here.
import { execFileSync } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { basename, dirname, join, relative } from 'node:path'

const intro = `Anify uses the Unreal\u00ae Engine. Unreal\u00ae is a trademark or registered trademark of Epic Games, Inc. in the United States of America and elsewhere.

Unreal\u00ae Engine, Copyright 1998 \u2013 2026, Epic Games, Inc. All rights reserved.

Epic Games, Inc. gives no warranty of any kind, express or implied, for the Unreal Engine technology in this package, and accepts no liability for it.
`

/** Parts that the linker may leave out completely, and the names it would keep of them. */
const optional: [record: RegExp, symbol: RegExp][] = [
  [/ThirdParty\/(Ogg|Vorbis)\//, /\b(ogg|vorbis)_/],
  [/ThirdParty\/HarfBuzz\//, /\bhb_/],
  [/ThirdParty\/LibTiff\//, /\bTIFF[A-Z]/],
  [/ThirdParty\/Intel\/ISPC\//, /\bispc::/],
  [/ThirdParty\/NVIDIA\/NVaftermath\//, /\bGFSDK_/],
  [/ThirdParty\/AtomicQueue\//, /\batomic_queue::/],
  [/ThirdParty\/xatlas\//, /\bxatlas::/],
  [/ThirdParty\/fTetWild\//, /\bfloatTetWild::/],
  [/\/MemPro\//, /\bMemPro::/],
  [/\/FramePro\//, /\bFramePro::/],
]
/** Headers for the drivers of graphics cards under DirectX, which no WebGPU shader can use. */
const directX = /Shaders\/Shared\/ThirdParty\/|ThirdParty\/(AMD|Intel\/ExtensionsFramework)\//

/** Records that do not lead to their license: another file of the engine, and the part of it if the license stands inside source code. */
const texts: Record<string, [file: string, part?: RegExp]> = {
  'DroidSans.tps': ['Source/ThirdParty/Licenses/AndroidOpenSourceProject_License.txt'],
  'WebGPU.tps': ['Platforms/Wasm/Build/ThirdParty/emdawnwebgpu/webgpu_cpp/LICENSE'],
  'LibOpus.tps': ['Source/ThirdParty/Licenses/Opus_License.txt'],
  'KismetMathLibrary.tps': ['Source/ThirdParty/Licenses/Boost_LICENSE.txt'],
  'Geometry-Tools-Engine.tps': ['Source/ThirdParty/Licenses/GTEngine_License.txt'],
  'WaitingQueue.tps': ['Source/ThirdParty/Licenses/Eigen_License.txt'],
  'Eigen-3.4.0.tps': ['Source/ThirdParty/Licenses/Eigen_License.txt'],
  'bend_sss_cpu_edit.tps': ['Source/ThirdParty/Licenses/Sony Bend Screen Space Shadows_edit.LICENSE'],
  'bend_sss_gpu_edit.tps': ['Source/ThirdParty/Licenses/Sony Bend Screen Space Shadows_edit.LICENSE'],
  'Voro++.tps': ['Source/Runtime/Experimental/Voronoi/Private/voro++/LICENSE'],
  'FastMathThirdParty.tps': ['Shaders/Private/FastMathThirdParty.ush', /The MIT License[^*]+/],
  'FXAAsource.tps': ['Shaders/Private/Fxaa3_11.ush', /COPYRIGHT[^]+?DAMAGES\./],
  'SubpixelMorphologicalAntialiasing.tps': ['Shaders/Private/SMAA/SMAA.ush', /Copyright \(C\) 2013[^]+?(?=\n \*\/)/],
  'stb_image_resize2.h.tps': ['Source/ThirdParty/stb_image_resize/stb_image_resize2.h', /ALTERNATIVE A[^]+(?=\n-+\nALTERNATIVE B)/],
}

export function read(path: string) {
  const bytes = readFileSync(path)
  const decode = (encoding: string) => new TextDecoder(encoding, { fatal: true, ignoreBOM: false }).decode(bytes).replaceAll('\r\n', '\n')
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return decode('utf-16le')
  try { return decode('utf-8') } catch { return decode('windows-1252') }
}

/** The records (.tps files) among those of the target that belong to code, shaders and files in the package. */
export function inPackage(records: string[], symbols: string, staged: string) {
  return records.filter((record) => {
    if (directX.test(record)) return false
    // The engine lists its whole Content folder. The package holds a small part of it.
    if (record.startsWith('Content/')) return staged.includes(`Engine/${dirname(record)}/`)
    const [, symbol] = optional.find(([path]) => path.test(record)) ?? []
    return !symbol || symbol.test(symbols)
  })
}

/** What a record says: the name, where the part comes from, and the text of its license if the engine has one. */
export function describe(engine: string, record: string) {
  const xml = read(join(engine, record))
  const field = (name: string) => new RegExp(`<${name}>([^]*?)</${name}>`).exec(xml)?.[1]?.trim() ?? ''
  const licenses = join(engine, 'Source/ThirdParty/Licenses')
  const files = new Map(readdirSync(licenses).map((file) => [file.toLowerCase(), file]))
  const stem = basename(record, '.tps')
  const guesses = [field('LicenseFolder').split(/[\\/]/).at(-1)!, ...[stem, field('Name')].flatMap((name) => ['.license', '_License.txt', '.LICENSE.txt'].map((end) => name + end))]
  const found = guesses.map((guess) => files.get(guess.toLowerCase())).find(Boolean)
  const [file, part] = texts[basename(record)] ?? [found && relative(engine, join(licenses, found))]
  const whole = file && read(join(engine, file))
  const text = part && whole ? part.exec(whole)?.[0] : whole
  if (file && !text?.trim()) throw new Error(`${file} holds no license for ${record}`)
  return { name: field('Name') || stem, source: /^https?:[^\s;]+/.exec(field('Eula'))?.[0], text: text?.trim() }
}

type Part = ReturnType<typeof describe>

export function compose(parts: Part[]) {
  const byText = Map.groupBy(parts.filter((part) => part.text), (part) => part.text)
  const rule = '='.repeat(80)
  const title = (group: Part[]) => [...new Set(group.map(({ name, source }) => source ? `${name} (${source})` : name))].sort().join('\n')
  return [
    intro,
    `This package contains the third-party software below. Unreal Engine's own records name it for the modules, shaders and files of this build.\n`,
    ...[...byText].map(([text, group]) => `${rule}\n${title(group)}\n${rule}\n\n${text}\n`).sort((a, b) => a.localeCompare(b, 'en')),
    `${rule}\nCode and methods for which Unreal Engine's records hold no license text\n${rule}\n\n${title(parts.filter((part) => !part.text))}\n`,
  ].join('\n')
}

export function writeNotices(ue: string, emsdk: string, project: string, stage: string) {
  const engine = join(ue, 'Engine')
  // Epic's list of the third-party records of a target: all modules in the link, their libraries, the shaders and the content.
  const log = execFileSync(join(engine, 'Build/BatchFiles/RunUAT.sh'), ['ListThirdPartySoftware', `-Project=${project}`, '-Target=AnifyUE|Shipping|Wasm'], { encoding: 'utf8', maxBuffer: 1 << 26 })
  // Some records only point to another one, which the installed engine may leave out.
  const listed = log.split('\n').map((line) => line.trim().replace(/\)$/, '').split(' (redirect from ')).map((paths) => paths.find((path) => path.endsWith('.tps') && existsSync(path)))
  const records = [...new Set(listed.filter((path) => path !== undefined).map((path) => relative(engine, path)))]
  if (!records.length) throw new Error('Unreal Engine listed no third-party software')
  // These lie beside the folders of their modules, where Epic's list does not look.
  const acl = 'Plugins/Animation/ACLPlugin'
  records.push(`${acl}/Animation Compression Library Plugin_v2.1.0.tps`, `${acl}/Source/ThirdParty/acl/Animation Compression Library_V2.1.0.tps`,
    `${acl}/Source/ThirdParty/acl/external/rtm/Realtime Math_v2.2.0.tps`, 'Plugins/Runtime/GeometryProcessing/WildMagic.tps')
  // The linker writes the first file, and the packaging the second.
  const symbols = read(join(`${stage}-Debug`, 'AnifyUE/Binaries/Wasm/AnifyUE-Wasm-Shipping.js.symbols'))
  const staged = read(join(`${stage}-Debug`, 'Manifest_UFSFiles_Wasm.txt'))
  const parts: Part[] = inPackage(records, symbols, staged).map((record) => describe(engine, record))

  // Every web build holds these, says Engine/Platforms/Wasm/Docs/THIRD-PARTY.md.
  const emscripten = join(emsdk, 'upstream/emscripten')
  const always: [name: string, path: string][] = [
    ['emdawnwebgpu', join(engine, 'Platforms/Wasm/Build/ThirdParty/emdawnwebgpu/webgpu_cpp/LICENSE')],
    ['emdawnwebgpu, WebGPU bindings', join(engine, 'Platforms/Wasm/Build/ThirdParty/emdawnwebgpu/webgpu/src/LICENSE')],
    ['Emscripten runtime', join(emscripten, 'LICENSE')],
    ['musl', join(emscripten, 'system/lib/libc/musl/COPYRIGHT')],
    ...['libcxx', 'libcxxabi', 'compiler-rt'].map((name): [string, string] => [`LLVM ${name}`, join(emscripten, `system/lib/${name}/LICENSE.TXT`)]),
  ]
  parts.push(...always.map(([name, path]) => ({ name, source: undefined, text: read(path).trim() })))
  writeFileSync(join(stage, 'NOTICES.txt'), compose(parts))
}
