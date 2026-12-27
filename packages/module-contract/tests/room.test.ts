import assert from 'node:assert/strict'
import test from 'node:test'
import { checkRoom } from '../src/check.ts'

const LIGHTS = 'KHR_lights_punctual'
const good = () => ({
  room: {
    schemaVersion: 1, id: 'test-room', name: { zh: '房间', en: 'Room' }, description: { zh: '测试', en: 'Test' }, author: 'Anify',
    spawn: { position: [0, 0, 1], yaw: 0 }, noCollision: ['rug'],
  } as Record<string, any>,
  // A floor of 4 by 4 metres, lifted by 2 and lowered by 2 again, so that a mistake in either matrix shows.
  gltf: {
    scenes: [{ nodes: [0] }],
    nodes: [{ children: [1, 2, 3], translation: [0, 2, 0] }, { name: 'floor', mesh: 0, translation: [0, -2, 0], scale: [2, 1, 2] }, { name: 'rug', mesh: 0, translation: [0, -1, 0] }, { name: 'lamp', extensions: { [LIGHTS]: { light: 0 } } }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ name: 'wood' }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 1, componentType: 5126, count: 4, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: 6, type: 'SCALAR' },
    ],
    bufferViews: [{ buffer: 0, byteLength: 48 }, { buffer: 0, byteOffset: 48, byteLength: 48 }, { buffer: 0, byteOffset: 96, byteLength: 12 }],
    buffers: [{ byteLength: 108 }],
    extensionsUsed: [LIGHTS],
    extensions: { [LIGHTS]: { lights: [{ type: 'point' }] } },
  } as Record<string, any>,
  binary: Buffer.concat([
    Buffer.from(new Float32Array([-1, 0, -1, 1, 0, -1, 1, 0, 1, -1, 0, 1, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0]).buffer),
    Buffer.from(new Uint16Array([0, 2, 1, 0, 3, 2]).buffer),
  ]),
})
type Parts = ReturnType<typeof good>

function pack({ gltf, binary }: Parts): Uint8Array {
  const json = Buffer.from(JSON.stringify(gltf))
  const text = Buffer.concat([json, Buffer.alloc(-json.length & 3, ' ')])
  const word = (...values: number[]) => Buffer.from(new Uint32Array(values).buffer)
  return Buffer.concat([word(0x46546c67, 2, 28 + text.length + binary.length, text.length, 0x4e4f534a), text, word(binary.length, 0x004e4942), binary])
}

/** The headers of pictures, which are all that the check reads. */
function png(width: number, height: number): Buffer {
  const bytes = Buffer.alloc(24)
  bytes.write('\x89PNG\r\n\x1a\n', 'latin1')
  bytes.writeUInt32BE(width, 16)
  bytes.writeUInt32BE(height, 20)
  return bytes
}
const jpeg = (width: number, height: number) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0, 0, 0])

function addImages(parts: Parts, ...images: Buffer[]) {
  parts.gltf.images = images.map((image, index) => {
    parts.gltf.bufferViews.push({ buffer: 0, byteOffset: parts.binary.length, byteLength: image.length })
    parts.binary = Buffer.concat([parts.binary, image])
    return { name: `picture ${index}`, bufferView: parts.gltf.bufferViews.length - 1 }
  })
}
const issuesOf = (change: (parts: Parts) => void) => {
  const parts = good()
  change(parts)
  return checkRoom(parts.room, pack(parts))
}

test('accepts a room at every limit', () => {
  assert.deepEqual(issuesOf(() => {}), [])
  assert.deepEqual(issuesOf((parts) => {
    addImages(parts, png(1024, 1024), jpeg(1024, 1024), png(2048, 1024))
    parts.gltf.materials = Array.from({ length: 25 }, () => ({ alphaMode: 'OPAQUE' }))
    parts.room.id = '4'.padEnd(40, '-a')
    parts.gltf.extensions[LIGHTS].lights[0].intensity = 100
    for (let light = 1; light < 4; light += 1) parts.gltf.nodes[0].children.push(parts.gltf.nodes.push({ extensions: { [LIGHTS]: { light: 0 } } }) - 1)
  }), [])
})

test('places nodes by a matrix as by its parts', () => {
  const turned = (node: object) => issuesOf(({ room, gltf }) => {
    // The floor, a wall of 4 by 1 metres before it is turned flat and moved under the spawn.
    Object.assign(gltf.nodes[1], { translation: undefined, scale: undefined }, node)
    gltf.nodes[2].translation = [0, -2, 9]
    room.spawn.position = [0, 0, 7.5]
  })
  const half = Math.SQRT1_2
  // A quarter turn around Y, so the long side of 8 metres reaches along Z.
  assert.deepEqual(turned({ rotation: [0, half, 0, half], translation: [0, -2, 0], scale: [8, 1, 1] }), [])
  assert.deepEqual(turned({ matrix: [0, 0, -8, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, -2, 0, 1] }), [])
  assert.match(turned({ translation: [0, -2, 0], scale: [8, 1, 1] }).join(), /nothing below it/)
})

test('takes 64 levels of JSON, and brackets inside a text are none', () => {
  const nested = (levels: number) => ({ gltf }: Parts) => { gltf.extras = ['[\\"[', JSON.parse('['.repeat(levels) + ']'.repeat(levels))] }
  assert.deepEqual(issuesOf(nested(62)), [])
  assert.match(issuesOf(nested(63)).join(), /nests more than 64 levels/)
})

test('stops at 100 issues when a scene names the same node again and again', () => {
  assert.equal(issuesOf(({ gltf }) => { gltf.scenes[0].nodes = Array(1000).fill(0) }).length, 100)
})

const invalid: [says: string, change: (parts: Parts) => void][] = [
  ['room.json: id: must be 2-40 lowercase', ({ room }) => { room.id = 'Pink_Room' }],
  ['room.json: id: must be 2-40 lowercase', ({ room }) => { room.id = '-room' }],
  ['room.json: id: must not be "new"', ({ room }) => { room.id = 'new' }],
  ['room.json: id: must be 2-40 lowercase', ({ room }) => { room.id = 'a'.repeat(41) }],
  ['room.json: name.en is required', ({ room }) => { delete room.name.en }],
  ['room.json: script is not part of the room format', ({ room }) => { room.script = 'alert(1)' }],
  ['room.json: noCollision[0]: must not be empty', ({ room }) => { room.noCollision = [''] }],
  ['room.json: description.en: must have at most 500 characters', ({ room }) => { room.description.en = 'x'.repeat(501) }],
  ['bytes; the maximum is 3145728', (parts) => { parts.binary = Buffer.alloc(3 * 1024 * 1024) }],
  ['has 4097 nodes; the maximum is 4096', ({ gltf }) => { gltf.nodes = Array(4097).fill({}) }],
  ['room.glb: meshes[0].primitives is required', ({ gltf }) => { gltf.meshes = [{}] }],
  ['uses the extension KHR_draco_mesh_compression in meshes[0]; only', ({ gltf }) => { gltf.meshes[0].primitives[0].extensions = { KHR_draco_mesh_compression: {} } }],
  ['uses the extension EXT_meshopt_compression in bufferViews[0]; only', ({ gltf }) => { gltf.bufferViews[0].extensions = { EXT_meshopt_compression: {} } }],
  ['uses the extension KHR_texture_basisu in textures[0]; only', ({ gltf }) => { gltf.textures = [{ extensions: { KHR_texture_basisu: {} } }] }],
  ['uses the extension KHR_materials_clearcoat in materials[0] "wood"; only', ({ gltf }) => { gltf.extensionsUsed.push('KHR_materials_clearcoat'); gltf.materials[0].extensions = { KHR_materials_clearcoat: {} } }],
  ['materials[0] "wood" is transparent (alphaMode BLEND)', ({ gltf }) => { gltf.materials[0].alphaMode = 'BLEND' }],
  ['has 26 materials; the maximum is 25', ({ gltf }) => { gltf.materials = Array(26).fill({}) }],
  ['has 51 images; the maximum is 50', ({ gltf }) => { gltf.images = Array(51).fill({}) }],
  ['has 1 animations', ({ gltf }) => { gltf.animations = [{}] }],
  ['has 1 skins', ({ gltf }) => { gltf.skins = [{}] }],
  ['without other files', ({ gltf }) => { gltf.buffers[0].uri = 'room.bin' }],
  ['images[0] must be stored inside room.glb', ({ gltf }) => { gltf.images = [{ uri: 'wood.png' }] }],
  ['images[0] "picture 0" is not a PNG or JPEG', (parts) => addImages(parts, Buffer.from('RIFF....WEBPVP8 '))],
  ['images[1] "picture 1" is 2049×8 pixels; each side must be 1 to 2048', (parts) => addImages(parts, png(8, 8), jpeg(2049, 8))],
  ['has 4194368 pixels in all its pictures; the maximum is 4194304', (parts) => addImages(parts, png(2048, 2048), png(8, 8))],
  ['nodes[1] "floor" is drawn with mode 1', ({ gltf }) => { gltf.meshes[0].primitives[0].mode = 1 }],
  ['nodes[1] "floor" has no indices', ({ gltf }) => { delete gltf.meshes[0].primitives[0].indices }],
  ['nodes[1] "floor" has no normals', ({ gltf }) => { delete gltf.meshes[0].primitives[0].attributes.NORMAL }],
  ['nodes[1] "floor" uses materials[7]', ({ gltf }) => { gltf.meshes[0].primitives[0].material = 7 }],
  ['materials[0] "wood" uses textures[0], which does not exist', ({ gltf }) => { gltf.materials[0].emissiveTexture = { index: 0 } }],
  ['materials[0] "wood" uses textures[0], which does not exist or has no image', ({ gltf }) => { gltf.textures = [{ source: 3 }]; gltf.materials[0].pbrMetallicRoughness = { baseColorTexture: { index: 0 } } }],
  ['nodes[1] "floor" has a position more than 10000 m away', ({ binary }) => { binary.writeFloatLE(10_001, 0) }],
  ['room.glb: reaches 201 m from its origin; it must be less than 200 m', ({ gltf }) => { gltf.nodes[1].scale = [200, 1, 200] }],
  ['room.glb: reaches 302 m from its origin', ({ gltf }) => { gltf.nodes[1].translation = [300, -2, 0] }],
  ['nodes[1] "floor" uses meshes[7]', ({ gltf }) => { gltf.nodes[1].mesh = 7 }],
  ['nodes[1] "floor" has damaged positions', ({ gltf }) => { gltf.accessors[0].count = gltf.accessors[1].count = 9 }],
  ['nodes[1] "floor" has damaged positions', ({ gltf }) => { gltf.bufferViews[2].byteOffset = 100 }],
  ['nodes[1] "floor" has 3 normals for 4 positions', ({ gltf }) => { gltf.accessors[1].count = 3 }],
  ['nodes[1] "floor" has 6 texture coordinates for 4 positions', ({ gltf }) => { gltf.meshes[0].primitives[0].attributes.TEXCOORD_0 = 2 }],
  ['nodes[1] "floor" has damaged texture coordinates', ({ gltf }) => { gltf.meshes[0].primitives[0].attributes.TEXCOORD_0 = 0 }],
  ['nodes[1] "floor" has 5 indices', ({ gltf }) => { gltf.accessors[2].count = 5 }],
  ['nodes[1] "floor" has the index 4, but only 4 positions', ({ binary }) => { binary.writeUInt16LE(4, 96) }],
  ['nodes[1] "floor" is scaled to nothing', ({ gltf }) => { gltf.nodes[1].scale = [2, 0, 2] }],
  ['nodes[1] "floor" is in the scene more than once', ({ gltf }) => { gltf.nodes[1].children = [1] }],
  ['nodes[9] does not exist', ({ gltf }) => { gltf.scenes[0].nodes = [9] }],
  ['shows nothing', ({ gltf }) => { gltf.scenes = [] }],
  ['nodes[3] "lamp" is a light of type spot', ({ gltf }) => { gltf.extensions[LIGHTS].lights[0].type = 'spot' }],
  ['nodes[3] "lamp" shines with an intensity of 100.5 candela; it must be 0 to 100', ({ gltf }) => { gltf.extensions[LIGHTS].lights[0].intensity = 100.5 }],
  ['nodes[3] "lamp" shines with an intensity of -1 candela', ({ gltf }) => { gltf.extensions[LIGHTS].lights[0].intensity = -1 }],
  ['nodes[3] "lamp" uses a light that does not exist', ({ gltf }) => { gltf.extensions[LIGHTS].lights = [] }],
  ['has 5 lights; the maximum is 4', ({ gltf }) => { for (let light = 0; light < 4; light += 1) gltf.nodes[0].children.push(gltf.nodes.push({ extensions: { [LIGHTS]: { light: 0 } } }) - 1) }],
  ['has 100004 triangles; the maximum is 100000, and the most are in nodes[4] "statue" with 100000', (parts) => {
    const { gltf } = parts
    gltf.bufferViews.push({ buffer: 0, byteOffset: parts.binary.length, byteLength: 300_000 })
    parts.binary = Buffer.concat([parts.binary, Buffer.alloc(300_000)])
    gltf.accessors.push({ bufferView: 3, componentType: 5121, count: 300_000, type: 'SCALAR' })
    gltf.meshes.push({ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 3 }] })
    gltf.nodes[0].children.push(gltf.nodes.push({ name: 'statue', mesh: 1 }) - 1)
  }],
  ['has 300008 vertices; the maximum is 300000, and the most are in nodes[4] "crowd" with 300000', ({ gltf }) => {
    gltf.meshes.push({ primitives: Array(75_000).fill({ attributes: { POSITION: 0, NORMAL: 1 } }) })
    gltf.nodes[0].children.push(gltf.nodes.push({ name: 'crowd', mesh: 1 }) - 1)
  }],
  ['spawn.position: x is 3, outside the room, which reaches from -2.00 to 2.00', ({ room }) => { room.spawn.position = [3, 0, 0] }],
  ['spawn.position has nothing below it', ({ room }) => { room.noCollision = ['rug', 'floor'] }],
  ['spawn.position is 1.00 m above the floor; the maximum is 0.5 m', ({ room }) => { room.spawn.position = [0, 1, 0] }],
]
for (const [says, change] of invalid) {
  test(`refuses a room: ${says}`, () => {
    const issues = issuesOf(change)
    assert.ok(issues.some((issue) => issue.includes(says)), issues.join('\n') || 'nothing was refused')
  })
}

test('refuses a file cut off at any byte', () => {
  const glb = pack(good())
  for (let length = 0; length < glb.length; length += 1) assert.notDeepEqual(checkRoom(good().room, glb.subarray(0, length)), [], `${length} bytes`)
})
