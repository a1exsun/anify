import type { Character } from '../src/character.ts'
import type { WorldSource } from '../src/check.ts'
import { webpOf } from '../src/picture.ts'

// A room, a world and a character for the tests of every package, so that no test needs a folder of rooms/ or worlds/.

export const LIGHTS = 'KHR_lights_punctual'
/** The parts of a small room without an issue. */
export const roomParts = () => ({
  room: {
    schemaVersion: 1, id: 'test-room', name: { zh: '房间', en: 'Room' }, description: { zh: '测试', en: 'Test' }, author: 'Anify', place: { type: 'town' },
    spawn: { position: [0, 0, 1], yaw: 0 }, noCollision: ['rug'],
  } as Record<string, any>,
  // A floor of 4 by 4 metres, lifted by 2 and lowered by 2 again, so that a mistake in either matrix shows.
  gltf: {
    asset: { version: '2.0' },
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
export type RoomParts = ReturnType<typeof roomParts>

export function pack({ gltf, binary }: { gltf: object; binary: Uint8Array }): Buffer {
  const json = Buffer.from(JSON.stringify(gltf))
  const text = Buffer.concat([json, Buffer.alloc(-json.length & 3, ' ')])
  const word = (...values: number[]) => Buffer.from(new Uint32Array(values).buffer)
  return Buffer.concat([word(0x46546c67, 2, 28 + text.length + binary.length, text.length, 0x4e4f534a), text, word(binary.length, 0x004e4942), binary])
}

/** The headers of a picture, which are all that the checks read. */
export const jpeg = (width: number, height: number, length = 0) => Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 0, 0, 0xff, 0xc2, 0, 11, 8, height >> 8, height & 255, width >> 8, width & 255, 1, 0, 0, 0, ...Buffer.alloc(length)])

/** The three files of the folder rooms/test-room. */
export function sampleRoom() {
  const { room, ...model } = roomParts()
  return { 'room.json': Buffer.from(JSON.stringify(room)), 'room.glb': pack(model), 'preview.jpg': jpeg(8, 8) }
}

const chunk = (name: string, data: Uint8Array) => ({ name, data })
/** A WebP with the headers that the checks read, such as cwebp writes them, and nothing behind them. */
export function webp(width: number, height: number, alpha = true, ...more: ReturnType<typeof chunk>[]): Buffer {
  const head = Buffer.alloc(10)
  head[0] = alpha ? 0x10 : 0
  head.writeUIntLE(width - 1, 4, 3)
  head.writeUIntLE(height - 1, 7, 3)
  const image = Buffer.from([0x30, 1, 0, 0x9d, 1, 0x2a, width & 255, width >> 8, height & 255, height >> 8])
  return Buffer.from(webpOf([chunk('VP8X', head), ...(alpha ? [chunk('ALPH', Buffer.alloc(3))] : []), chunk('VP8 ', image), ...more]))
}

export const testCharacter = () => ({
  schemaVersion: 1 as const, id: 'test-friend', author: 'Anify', age: 30, name: { zh: '守灯人', en: 'Keeper' }, title: { zh: '灯塔的主人', en: 'Master of the lighthouse' },
  description: { zh: '守着一座旧灯塔。', en: 'Keeps an old lighthouse.' }, greeting: { zh: '进来，外面冷。', en: 'Come in, it is cold.' },
  persona: 'You are the keeper of an old lighthouse. You speak in short sentences.',
  face: { x: 0.4, y: 0.05, width: 0.2, height: 0.15 }, figure: { x: 0.1, y: 0, width: 0.8, height: 1 },
}) satisfies Character

/** The two files that the folder characters/test-friend must have. */
export const sampleCharacter = () => ({ 'character.json': Buffer.from(JSON.stringify(testCharacter())), 'portrait.webp': webp(600, 900) })

/** The parts of a model of a character without an issue: one triangle on one bone, which the animation Idle turns. */
export const figureParts = () => {
  const identity = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]
  const pieces: Uint8Array[] = [
    new Uint8Array(new Float32Array([-0.2, 0, 0, 0.2, 0, 0, 0, 1.7, 0]).buffer), new Uint8Array(12), new Uint8Array(new Uint8Array(12).map((_, at) => at % 4 ? 0 : 255)),
    new Uint8Array(new Uint16Array([0, 1, 2, 0]).buffer), new Uint8Array(new Float32Array(identity).buffer), new Uint8Array(new Float32Array([0, 1]).buffer),
    new Uint8Array(new Float32Array([0, 0, 0, 1, 0, 1, 0, 0]).buffer), webp(16, 16), new Uint8Array(new Uint32Array([2]).buffer),
  ]
  const bufferViews: Record<string, any>[] = []
  let length = 0
  for (const piece of pieces) {
    bufferViews.push({ buffer: 0, byteOffset: length, byteLength: piece.length })
    length += piece.length
  }
  return {
    gltf: {
      asset: { version: '2.0' },
      extensionsUsed: ['EXT_texture_webp', 'KHR_materials_unlit'],
      scenes: [{ nodes: [0, 1] }],
      nodes: [{ name: 'body', mesh: 0, skin: 0 }, { name: 'hip' }],
      meshes: [{ primitives: [{ attributes: { POSITION: 0, JOINTS_0: 1, WEIGHTS_0: 2 }, indices: 3, material: 0, targets: [{ POSITION: 7 }] }] }],
      materials: [{ name: 'skin', alphaMode: 'BLEND', extensions: { KHR_materials_unlit: {} }, pbrMetallicRoughness: { baseColorTexture: { index: 0 } } }],
      textures: [{ extensions: { EXT_texture_webp: { source: 0 } } }],
      images: [{ name: 'face', mimeType: 'image/webp', bufferView: 7 }],
      skins: [{ joints: [1], inverseBindMatrices: 4 }],
      animations: [{ name: 'Idle', channels: [{ sampler: 0, target: { node: 1, path: 'rotation' } }], samplers: [{ input: 5, output: 6 }] }],
      accessors: [
        { bufferView: 0, componentType: 5126, count: 3, type: 'VEC3' }, { bufferView: 1, componentType: 5121, count: 3, type: 'VEC4' },
        { bufferView: 2, componentType: 5121, count: 3, type: 'VEC4', normalized: true }, { bufferView: 3, componentType: 5123, count: 3, type: 'SCALAR' },
        { bufferView: 4, componentType: 5126, count: 1, type: 'MAT4' }, { bufferView: 5, componentType: 5126, count: 2, type: 'SCALAR' }, { bufferView: 6, componentType: 5126, count: 2, type: 'VEC4' },
        // As Blender writes an expression: nothing but the one corner that moves.
        { componentType: 5126, count: 3, type: 'VEC3', sparse: { count: 1, indices: { bufferView: 8, componentType: 5125 }, values: { bufferView: 0, byteOffset: 24 } } },
      ],
      bufferViews,
      buffers: [{ byteLength: length }],
    } as Record<string, any>,
    binary: Buffer.concat(pieces),
  }
}

type LocaleData = Record<'metadata', Record<string, any>> & { campaigns: any[]; documents: Record<string, string> }
/** The world of the folder worlds/test-bay: a town between two places for adventures, with a short prologue and one campaign. */
export function sampleWorld() {
  const locale = (text: (zh: string, en: string) => string): LocaleData => {
    const area = { icon: '', mapX: 0, mapY: 0, unlocked: true, realmId: 'test-bay', regionId: 'shore' }
    const attributes = { perception: 5, agility: 5, strength: 5, intelligence: 5, charisma: 5 }
    const place = { requirements: [], defaultAreaId: 'harbor', mapX: 0, mapY: 0 }
    const name = text('试验湾', 'Test Bay')
    const description = text('一片小海湾。', 'A small bay.')
    return {
      metadata: {
        world: {
          id: 'test-bay', name, description, version: '1.0.0', type: 'campaign', available: true, coverImage: '/background.webp',
          prologue: {
            originAreaId: 'cellar', areaId: 'marsh', guide: text('一页纸被剪过。', 'Somebody cut a page.'),
            opening: { narrative: text('你捡到一页纸。', 'You find a page.'), choices: [text('看', 'Look'), text('听', 'Listen'), text('等', 'Wait')] },
            steps: [
              { story: text('纸上有刀痕。', 'The page shows the mark of a knife.'), effects: { quest: {
                id: 'cut-page', name: text('剪过的纸', 'The Cut Page'), description, category: 'main',
                objectives: [{ id: 'trace', description }], rewards: [], completionConditions: [{ type: 'flag_set', target: 'page-traced' }],
              } } },
              { story: text('你找到了刀。', 'You find the knife.'), effects: { flags: ['page-traced'] } },
              { story: text('故事结束。', 'The story ends.'), effects: { end: true } },
            ],
          },
        },
        areas: [
          { ...area, id: 'cellar', name: text('地窖', 'Cellar'), type: 'town', dangerLevel: 0, connectedAreas: ['marsh'] },
          { ...area, id: 'harbor', name: text('港口', 'Harbor'), type: 'town', dangerLevel: 0, connectedAreas: ['marsh', 'tower'] },
          { ...area, id: 'marsh', name: text('盐沼', 'Marsh'), type: 'adventure', dangerLevel: 1, connectedAreas: ['cellar', 'harbor'], encounterEnemyIds: ['crab'] },
          { ...area, id: 'tower', name: text('灯塔', 'Tower'), type: 'adventure', dangerLevel: 1, connectedAreas: ['harbor'], encounterEnemyIds: ['wisp'] },
        ],
        characters: [
          { id: 'keeper', name: text('守灯人', 'Keeper'), location: 'harbor' }, { id: 'scout', name: text('向导', 'Scout'), location: 'marsh' },
        ].map((person) => ({ ...person, description, portrait: '/background.webp', role: 'npc', baseFavorability: 0, attributes })),
        outfits: [],
        starterKit: { enabled: false, grants: [] },
        equipment: [],
        items: [],
        quests: [],
        enemies: ['crab', 'wisp'].map((id) => ({ id, name: id, description, level: 1, health: 20, attributes, abilities: [], drops: [], experience: 1, gold: 1 })),
        grimoire: [{ id: 'flare', name: text('灯焰', 'Flare'), description, icon: '', type: 'active', element: 'light', playerLearnable: true, learnLevel: 1 }],
        realms: [{ ...place, id: 'test-bay', name, description, icon: '', accessible: true, connectedRealms: [] }],
        regions: [{ ...place, id: 'shore', name: text('海岸', 'Shore'), realmId: 'test-bay', unlocked: true }],
      },
      campaigns: [{
        id: 'dark-lamp', title: text('熄灭的灯', 'The Dark Lamp'), order: 1, summary: description, worldview: description, presetStory: description, presetCharacters: [],
        tasks: [
          { id: 'find-oil', title: text('灯油', 'The Oil'), objective: description, locationAreaId: 'marsh', completionFlagKey: 'oil-found', gmGuidance: description },
          { id: 'light-lamp', title: text('点灯', 'The Lamp'), objective: description, locationAreaId: 'tower', completionFlagKey: 'lamp-lit', prerequisiteTaskIds: ['find-oil'], gmGuidance: description },
        ],
      }],
      documents: {},
    }
  }
  return { schemaVersion: 1, worldId: 'test-bay', author: 'Anify', locales: { zh: locale((zh) => zh), en: locale((_, en) => en) } } satisfies WorldSource
}
