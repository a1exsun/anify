import assert from 'node:assert/strict'
import test from 'node:test'
import { characterModelIssues } from '../src/check-character-model.ts'
import { CHARACTER_MODEL as LIMITS } from '../src/character-limits.ts'
import { figureParts, jpeg, pack, webp } from './sample.ts'

type Parts = ReturnType<typeof figureParts>
const issuesOf = (change: (parts: Parts) => void) => {
  const parts = figureParts()
  change(parts)
  return characterModelIssues(pack(parts)).map((issue) => issue.replace(/^model\.glb: /, ''))
}
const addView = (parts: Parts, bytes: Uint8Array) => {
  const { gltf, binary } = parts
  parts.binary = Buffer.concat([binary, bytes])
  return gltf.bufferViews.push({ buffer: 0, byteOffset: binary.length, byteLength: bytes.length }) - 1
}

test('a person with bones, an animation, an expression and transparent WebP materials is fine, and so is one without', () => {
  assert.deepEqual(issuesOf(() => {}), [])
  assert.deepEqual(issuesOf(({ gltf }) => {
    delete gltf.nodes[0].skin
    delete gltf.skins
    delete gltf.animations
    delete gltf.meshes[0].primitives[0].indices
  }), [])
})

test('compressed data counts by what it becomes, and only the compressed part has to lie in the file', () => {
  const compress = (parts: Parts, count: number) => {
    const { gltf } = parts
    gltf.extensionsUsed.push('EXT_meshopt_compression')
    gltf.buffers.push({ byteLength: count * 12, extensions: { EXT_meshopt_compression: { fallback: true } } })
    gltf.bufferViews[0] = { buffer: 1, byteLength: count * 12, byteStride: 12, extensions: { EXT_meshopt_compression: { buffer: 0, byteOffset: 0, byteLength: 20, byteStride: 12, count, mode: 'ATTRIBUTES' } } }
    gltf.accessors[7].sparse.values = { bufferView: 4 }
  }
  assert.deepEqual(issuesOf((parts) => compress(parts, 3)), [])
  assert.match(issuesOf((parts) => compress(parts, 2)).join(), /^accessors\[0\] is damaged or leaves its data$/)
  assert.match(issuesOf((parts) => compress(parts, 1e8)).join(), /^becomes 1200000\d+ bytes of meshes and animations; the maximum is 67108864$/)
  assert.match(issuesOf((parts) => { compress(parts, 3); parts.gltf.bufferViews[0].extensions.EXT_meshopt_compression.byteLength = 1e6 }).join(), /^bufferViews\[0\] leaves the file$/)
  // Another buffer that is not only a name for what the data becomes.
  assert.match(issuesOf((parts) => { compress(parts, 3); delete parts.gltf.buffers[1].extensions }).join(), /one binary chunk/)
})

test('says what a phone can not load', () => {
  for (const [change, ...expected] of [
    [({ gltf }) => { gltf.extensionsRequired = ['KHR_draco_mesh_compression'] }, `uses the extension KHR_draco_mesh_compression; only ${LIMITS.extensions.join(', ')} are allowed`],
    [({ gltf }) => { gltf.materials[0].extensions.KHR_materials_clearcoat = {} }, `uses the extension KHR_materials_clearcoat; only ${LIMITS.extensions.join(', ')} are allowed`],
    [({ gltf }) => { gltf.images[0] = { uri: 'face.png' } }, 'images[0] must be stored inside model.glb'],
    [({ gltf }) => { gltf.buffers[0].uri = 'body.bin' }, 'must hold all its data in the one binary chunk, without other files'],
    [(parts) => { parts.gltf.images[0].bufferView = addView(parts, webp(2049, 16)) }, 'images[0] "face" is 2049×16 pixels; each side must be 1 to 2048'],
    [(parts) => { const bufferView = addView(parts, jpeg(2048, 2048)); parts.gltf.images = Array(9).fill({ bufferView }) }, `has ${9 * 2048 * 2048} pixels in all its pictures; the maximum is ${LIMITS.pixels}, such as eight of 2048×2048`],
    [({ gltf }) => { gltf.images[0].bufferView = 0 }, 'images[0] "face" is not a WebP or PNG or JPEG picture'],
    [({ gltf }) => { for (let node = 0; node < 4; node += 1) gltf.nodes[1].children = [...(gltf.nodes[1].children ?? []), gltf.nodes.push({ mesh: 0 }) - 1]; gltf.accessors[3].count = 75_000 },
      'has 125000 triangles; the maximum is 100000, and the most are in nodes[5] with 25000', 'accessors[3] is damaged or leaves its data'],
    [({ gltf }) => { gltf.nodes[1].children = [0] }, 'nodes[0] "body" is in the scene more than once'],
    [({ gltf }) => { gltf.scenes = [] }, 'shows nothing'],
    [({ gltf }) => { gltf.bufferViews[7].byteLength = 1e6 }, 'bufferViews[7] leaves the file', 'images[0] "face" must be stored inside model.glb'],
    [({ gltf }) => { gltf.accessors[7].sparse.values.byteOffset = 28 }, 'accessors[7] is damaged or leaves its data'],
    [({ gltf }) => { gltf.accessors[5].byteOffset = 1; gltf.accessors[5].count = 1 }, 'accessors[5] is damaged or leaves its data'],
    [({ gltf }) => { gltf.accessors[1].count = 2 }, 'meshes[0] does not have as many of each attribute as positions'],
    [({ gltf }) => { gltf.skins[0].joints = [1, 1] }, 'skins[0] does not have a matrix for each of its joints'],
    [({ gltf }) => { gltf.skins[0].joints = [7] }, 'skins[0] uses nodes[7], which does not exist'],
    [({ gltf }) => { gltf.animations[0].channels[0].sampler = 3 }, 'animations[0] "Idle" uses a sampler that does not exist'],
    [({ gltf }) => { gltf.textures = [{}] }, 'textures[0] has no image'],
    [({ gltf }) => { gltf.meshes[0].primitives[0].mode = 1 }, 'meshes[0] is drawn with mode 1; only triangles (4) are allowed'],
    [({ gltf }) => { gltf.skins[0].joints = Array(1000).fill(9) }, ...Array(100).fill('skins[0] uses nodes[9], which does not exist')],
  ] as [(parts: Parts) => void, ...string[]][]) assert.deepEqual(issuesOf(change), expected, String(change))
})

test('only a whole glTF binary of the right size is opened', () => {
  const glb = pack(figureParts())
  for (const bytes of [Buffer.alloc(0), Buffer.from('glTF'), glb.subarray(0, -1), Buffer.from('{"asset":{"version":"2.0"}}')]) assert.match(characterModelIssues(bytes).join(), /^model\.glb: is not a glTF 2\.0 binary file/)
  assert.deepEqual(characterModelIssues(Buffer.alloc(LIMITS.bytes + 1)), [`model.glb: is ${LIMITS.bytes + 1} bytes; the maximum is ${LIMITS.bytes}`])
  assert.match(issuesOf(({ gltf }) => { gltf.extras = 'a'.repeat(LIMITS.jsonBytes) }).join(), /^holds \d+ bytes of JSON; the maximum is 3145728$/)
  // A note may say anything.
  assert.deepEqual(issuesOf(({ gltf }) => { gltf.extras = { extensions: { VRM: {} } } }), [])
})
