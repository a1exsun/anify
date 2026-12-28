import type { Kind } from '@anify/module-contract/modules'
import { MAX_PICTURES as MAX_WORLD_PICTURES } from '@anify/module-contract/publish-world'

/** That the AI gets to see in one run. */
export const MAX_PICTURES = 4
export const LICENCE = 'CC-BY-4.0'

export const record = (value: unknown) => (value !== null && typeof value === 'object' ? value : {}) as Record<string, unknown>

/** The page that apps show in the chat under a call of open. */
export const CHAT_PAGE = { uri: 'ui://anify/live.html', name: 'live', description: 'The room or the world, live while the AI changes it', mimeType: 'text/html;profile=mcp-app' }

/** What an MCP tool answers. */
export type ToolResult = {
  isError: boolean
  content: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>
}

export const failed = (text: string): ToolResult => ({ isError: true, content: [{ type: 'text', text }] })
export const answered = (value: unknown): ToolResult => ({ isError: false, content: [{ type: 'text', text: JSON.stringify(value) }] })

export const isKind = (value: unknown): value is Kind => value === 'room' || value === 'world'

/** In both guides, because an AI that keeps its helpers as a text loses its first run. */
const HELPERS = 'eval and new Function do not work here. To use a function of yours again, put it on globalThis, such as globalThis.addBox = (…) => { … }: it is still there in the next run, until the page is opened anew.'

/** What the AI learns when it connects. */
export const INSTRUCTIONS = `Build a room or a whole world for Anify together with the user, live on a page in this chat or on their phone. A room is a place in 3D that players walk around in. A world is an adventure with a map, people, enemies and quests, which a game master tells to each player. Speak the language of the user.

1. Call open with the kind and read the guide it returns. Some apps show the page right in the chat under this call. So begin with a small run: if it answers, the page is open and the user needs no link. If it says that nobody has the page open, give the user the link and ask them to open it. The page must stay on the screen: in the background it stands still. When it has moved out of sight in the chat, call open with the draft to show it again. Whoever has the link can change the draft: to show it to friends, the user copies the link of the button that tries it out on that page.
2. Call run to change the draft. Work in small steps: change, look, change again. Stop when the user is happy.
3. Before submit, tell the user that everything in the draft becomes public under CC BY 4.0, also the name of the author, and submit only after they agree. Never write an email address into a draft.

The code of run is the body of an async function. Between two runs the draft stays as it is, but variables do not. console.log and return give you any value. run answers with value, error, logs, ms, the pictures you looked at, and issues: what submit would refuse.`

const ROOM = `${HELPERS}

In scope of run:
- THREE (all of three.js), RoundedBoxGeometry, mergeGeometries
- scene: the room, a THREE.Group. Metres, Y up, floor at y=0. Name the objects, so that you can find and change them later. Players stand inside and look around: build a floor, four walls and a ceiling, because everything that is missing is black. Make each wall, the ceiling and each piece of furniture a mesh of its own: the game gives every mesh one box to bump into, and players walk through a box that reaches around the spawn. Of the lights, only PointLight becomes part of the room: intensity in candela, usually 1 to 30, at most 100.
- room: its room.json { schemaVersion: 1, id, name: {zh, en}, description: {zh, en}, author, spawn: {position: [x, y, z], yaw}, noCollision }. Change its fields directly. id is lowercase words with hyphens. Write name (up to 80 characters) and description (up to 500) in Chinese and in English. The spawn is where the player's feet are; yaw 0 looks to -Z and 90 to -X. noCollision lists the first letters of the names of objects that players walk through.
- look({ from: [x, y, z], to: [x, y, z], fov, cover }): takes a photo for you, at most ${MAX_PICTURES} in one run. From outside the room, the walls and the ceiling on that side are left out. With cover: true it also becomes the picture of the room in the game, which submit needs.

Five to ten runs are usually enough. If you have the tool submit, ask which name to use as author. Otherwise the user gives it when submitting, so leave author empty. Limits: 3 MB, 100,000 triangles, 25 materials, 4 lights, no transparency, no animation.`

const WORLD = `${HELPERS}

In scope of run:
- world: the whole world.json { schemaVersion: 1, worldId, author, locales: { zh, en } }. Change it directly. Both languages have the same form { metadata, campaigns, documents } and the same IDs, numbers and pictures; only the texts differ, and every text is needed in both. worldId is lowercase words with hyphens and equals metadata.world.id in both languages. No ID contains a space.
- format: the JSON Schema of one language. "translated" marks the texts, and "refersTo" the list that an ID must come from. Read the part you need, such as format.properties.metadata.properties.areas.
- example: a finished world, or undefined if this installation has none. Read how it is done, or begin with a copy: Object.assign(world, example). Then replace its worldId, its author, both metadata.world.id, its stories and its names.
- gallery: pictures of the website that every world may use, each with its path and what it shows. They belong to Anify and keep their copyright, while the world becomes CC BY 4.0: write their path into the world, and never copy one with picture().
- await picture(name, source): keeps a canvas, the text of an SVG or a Blob as pictures/<name>.jpg and returns that path, which you write into the world. A picture that has the name already is replaced; picture(name, null) removes it. At most ${MAX_WORLD_PICTURES}, and all must be used. Draw on a canvas, write an SVG, or render with THREE (all of three.js; RoundedBoxGeometry and mergeGeometries are there too).
- await look(path, …): shows you pictures/… or a picture of the gallery, at most ${MAX_PICTURES} in one run. Look at everything you draw.
- fight(enemyId, { level }): fights 200 battles by the rules of the game, for a player of this level who only attacks and wears nothing. Returns wins, losses, unfinished, and on average the rounds and the share of health that is left after a win. New players begin at level 1.

A world that players can enter needs:
- a starting town and an adventure area, both unlocked, that name each other in connectedAreas. mapX and mapY go from 0 to 100, with y down.
- a realm whose id is the worldId and whose defaultAreaId is the starting town.
- people with a personality and a backstory (the game master reads the first 400 characters), enemies that a fight shows to be fair, quests with rewards, and a coverImage.
A prologue is optional: a first adventure in fixed steps. The example has one, if there is an example.

Fill in one part per run: the idea and the map first, then the people, the enemies and items, the quests, the pictures. Generate both languages in one go, from a list with the texts of both. The user sees each change at once and can add photos of their own, which only they can choose. Each becomes pictures/photo-<number>.jpg and appears in issues as an unused picture; look at it and find it a place. The user can try the world in the game as soon as there are no issues but a missing author. If you have the tool submit, ask which name to use as author. Otherwise the user gives it when submitting, so leave author empty. Limits: 900 KB of text, 200 KB for each picture.`

/** How to build one of each kind, which open returns. */
export const GUIDES: Record<Kind, string> = { room: ROOM, world: WORLD }

const draft = { type: 'string', description: 'The ID that open returned.' }

/** Only the AI may call the tools, not the page in the chat, because the code of the AI runs there without anybody having agreed to it. */
const visibility = ['model']
/** Helps an app to ask the user only where it matters. */
const HARMLESS = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }

export const TOOLS = [
  {
    name: 'open',
    description: 'Begin a new empty room or world, or continue a draft. Returns the draft, the link with which the user sees and changes it, the other drafts of the account and a guide to building one of this kind. Drafts that were never submitted disappear after 30 days without a change.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['room', 'world'], description: 'What to begin. Required without a draft.' }, draft: { type: 'string', description: 'A draft to continue. Leave it out to begin a new one.' } }, additionalProperties: false },
    annotations: HARMLESS,
    _meta: { ui: { resourceUri: CHAT_PAGE.uri, visibility } },
  },
  {
    name: 'run',
    description: 'Run JavaScript in the draft on the phone of the user. Returns its value, logs, error, pictures and what is still wrong with the draft.',
    inputSchema: { type: 'object', properties: { draft, code: { type: 'string' } }, required: ['draft', 'code'], additionalProperties: false },
    annotations: HARMLESS,
    _meta: { ui: { visibility } },
  },
  {
    name: 'submit',
    description: 'Offer the finished draft to the game, or renew what was offered before. It becomes public. Returns the address of the pull request. Call it only after the user agreed to the licence.',
    inputSchema: { type: 'object', properties: { draft, licence: { type: 'string', enum: [LICENCE] } }, required: ['draft', 'licence'], additionalProperties: false },
    // What was public once cannot be taken back.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    _meta: { ui: { visibility } },
  },
]
