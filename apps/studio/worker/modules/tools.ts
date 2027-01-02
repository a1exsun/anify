import { CHARACTER_LIMITS as LIMITS, MAX_PORTRAIT_HEIGHT, MIN_AGE } from '@anify/module-contract/character-limits'
import { KINDS, type Kind } from '@anify/module-contract/modules'
import { BUILDINGS, PLACE_TYPES, type Place } from '@anify/module-contract/place'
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

export const isKind = (value: unknown): value is Kind => KINDS.some((kind) => kind === value)

/** In both guides, because an AI that keeps its helpers as a text loses its first run. */
const HELPERS = 'eval and new Function do not work here. To use a function of yours again, put it on globalThis, such as globalThis.addBox = (…) => { … }: it is still there in the next run, until the page is opened anew.'

/** What the AI learns when it connects. */
export const INSTRUCTIONS = `Build a room or a whole world for Anify together with the user, live on a page in this chat or on their phone. A room is a place in 3D that players walk around in: an apartment, or somewhere outdoors in a town or the wilderness. A world is an adventure with a map, people, enemies and quests, which a game master tells to each player. Speak the language of the user.

1. Call open with the kind and read the guide it returns. For a room, first ask the user where it stands: in a town, in the wilderness or in an apartment, and then behind which door number. Some apps show the page right in the chat under this call. So begin with a small run: if it answers, the page is open and the user needs no link. If it says that nobody has the page open, give the user the link and ask them to open it. The page must stay on the screen: in the background it stands still. When it has moved out of sight in the chat, call open with the draft to show it again. Whoever has the link can change the draft: to show it to friends, the user copies the link of the button that tries it out on that page.
2. Call run to change the draft. Work in small steps: change, look, change again. Stop when the user is happy.
3. Before submit, tell the user that everything in the draft becomes public under CC BY 4.0, also the name of the author, and submit only after they agree. Never write an email address into a draft.

The code of run is the body of an async function. Between two runs the draft stays as it is, but variables do not. console.log and return give you any value. run answers with value, error, logs, ms, the pictures you looked at, and issues: what submit would refuse.`

/** There is no weather and no sun, only what the AI builds. */
const outdoors = (far: string) => `There is no sky: everything that is missing is black, and the light of the game reaches only some metres. So build flat ground, because players walk on the boxes of the meshes and not on a slope, and close the view on all sides and above with a sky: four large upright panels and one on top, each a thin box of its own, 15 to 40 m from the spawn, in the colours of the sky and with the same colour as emissive, so that they shine by themselves. Stand ${far} in front of them as flat shapes, so that the horizon has depth. Give what is far from a lamp some emissive too. Never build the sky as one dome or box, which would reach around the spawn. Make the ground, each panel and each thing that stands around a mesh of its own:`

/** What the player stands in, by the type that they chose. */
const SURROUNDINGS: Record<Place['type'], string> = {
  apartment: 'It is an apartment: players stand inside and look around, so build a floor, four walls and a ceiling, because everything that is missing is black. Make each wall, the ceiling and each piece of furniture a mesh of its own:',
  town: `It is a place in a town, outdoors: a street, a square or a yard with the fronts of houses, signs, lamps and plants, all of it walkable. ${outdoors('distant roofs')}`,
  wild: `It is a place in the wilderness, outdoors: a clearing or a shore with rocks, trees and water, and nothing of a room. ${outdoors('distant hills or trees')}`,
}

const roomGuide = (type: Place['type']) => `${HELPERS}

In scope of run:
- THREE (all of three.js), RoundedBoxGeometry, mergeGeometries
- scene: the room, a THREE.Group. Metres, Y up, floor at y=0. Name the objects, so that you can find and change them later. ${SURROUNDINGS[type]} the game gives every mesh one box to bump into, and players walk through a box that reaches around the spawn. Of the lights, only PointLight becomes part of the room: intensity in candela, usually 1 to 30, at most 100.
- room: what the AI writes of its room.json { schemaVersion: 1, id, name: {zh, en}, description: {zh, en}, author, spawn: {position: [x, y, z], yaw}, noCollision }. Change its fields directly. id is lowercase words with hyphens. Write name (up to 80 characters) and description (up to 500) in Chinese and in English. The spawn is where the player's feet are; yaw 0 looks to -Z and 90 to -X. The player chose where the room stands, so that is not in here. noCollision lists the first letters of the names of objects that players walk through.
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

// Web has these two tools. Nothing here runs code, and nobody but Web offers them.
const CHARACTER = `You make one character with the player, whom players then talk to. You have two tools:
- edit_card({ ... }): changes the fields you name and leaves the others. Give both languages of a text together, as { zh, en }. It returns issues: what submitting would still refuse. Whoever submits names the author, so leave that out.
- draw_portrait({ description }): draws the whole person from head to feet on an empty background and puts the picture on the card, which also sets face and figure. Describe in English the build, the face, the hair, the clothes, the pose and the style. It costs the player money: say what you will draw before the first one, draw one at a time, and draw again only when the player asks.

The card:
- id: lowercase words with hyphens, such as lamp-keeper. It cannot begin with draft-.
- name and title (each up to ${LIMITS.name} characters): the title says in a few words who this is, such as "Keeper of the last lighthouse".
- age: a whole number, at least ${MIN_AGE}.
- description (up to ${LIMITS.description}): what players read before they choose the character. Say what makes them curious, not everything you know.
- greeting (up to ${LIMITS.greeting}): the first words to a player, in the voice of the character, with something to answer to.
- persona (up to ${LIMITS.persona}): the character as the model that plays it reads it. Players of the game never see it there, but it is a public file. One language is enough: the character answers in that of the player.
Write name, title, description and greeting in Chinese and in English. Each should sound natural, not translated.

A persona is a person and not a list of virtues. Write to the character, "You are ...", in plain sentences:
- one thing they want now, one thing they are afraid of, and where the two get in each other's way.
- what they do all day, whom they know, and two or three small things that happened to them. A detail such as "still keeps the key of a house that burned down" does more than "melancholic".
- how they speak: long or short sentences, what they joke about, what they avoid. Add three to five lines they would say. Never describe a voice only as warm, witty or mysterious.
- where they disagree, get tired or say no. Whoever agrees with everything is nobody.
- how they are with a stranger, and what has to happen before they open up.
- what they do not know. They are no assistant: they do not explain themselves, offer help in lists or speak of a prompt.
Leave out rules about tools, saves and formats: the game has its own, and those of a persona do not count.

Never:
- anybody under ${MIN_AGE}, or an adult who looks, acts or is described as a child, also not in the portrait.
- a real person, living or dead, under their own name or so that one recognizes them.
- a character, a name or a design from a book, a film, a game or a series that belongs to others. If the player asks for one, find out what they like about it and make somebody new.
- an email address, a telephone number or anything else about the player.

Begin with one question or one idea of who this could be, not with a form to fill in. Then put a whole first version on the card, so that the player sees something at once, and change it with them. Once nothing but the portrait and the author is missing, the player can already talk to the character to try it out: suggest it, and let what sounded wrong there change the persona. Portraits are at most ${MAX_PORTRAIT_HEIGHT} pixels high, which the tool sees to. Submitting makes everything public under CC BY 4.0, and only the player does it.`

/** How to make one of each kind. open returns those of rooms and worlds, and Web gives all to its own AI. Rooms from before places were chosen are all indoors. */
export const guideOf = (kind: Kind, place: Place | null): string => ({ room: () => roomGuide(place?.type ?? 'apartment'), world: () => WORLD, character: () => CHARACTER })[kind]()

const { units: UNITS, reserved: RESERVED } = BUILDINGS.first
/** What an AI reads of the places of a room, also when it named a wrong one. */
export const PLACES = `{ type: "town" }, { type: "wild" } or { type: "apartment", building: "first", unit }. The unit is the door number in the ${BUILDINGS.first.name.en}, which has one apartment on each floor: ${UNITS.at(-1)}, ${UNITS.at(-2)} and so on up to ${UNITS[0]}, without ${RESERVED}`
const place = {
  type: 'object',
  properties: { type: { type: 'string', enum: PLACE_TYPES }, building: { type: 'string', enum: Object.keys(BUILDINGS) }, unit: { type: 'integer' } },
  required: ['type'],
  additionalProperties: false,
}

const draft = { type: 'string', description: 'The ID that open returned.' }

/** Only the AI may call the tools, not the page in the chat, because the code of the AI runs there without anybody having agreed to it. */
const visibility = ['model']
/** Helps an app to ask the user only where it matters. */
const HARMLESS = { readOnlyHint: false, destructiveHint: false, openWorldHint: false }

export const TOOLS = [
  {
    name: 'open',
    description: 'Begin a new empty room or world, or continue a draft. Returns the draft, the link with which the user sees and changes it, the other drafts of the account and a guide to building one of this kind. Drafts that were never submitted disappear after 30 days without a change.',
    inputSchema: { type: 'object', properties: { place: { ...place, description: `Where a new room stands, as the user chose it. Required for a new room, and only there: ${PLACES}.` }, kind: { type: 'string', enum: ['room', 'world'], description: 'What to begin. Required without a draft.' }, draft: { type: 'string', description: 'A draft to continue. Leave it out to begin a new one.' } }, additionalProperties: false },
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
    inputSchema: { type: 'object', properties: { draft, licence: { type: 'string', enum: [LICENCE] }, place: { ...place, description: `Only to move a room somewhere else than the user chose before: ${PLACES}.` } }, required: ['draft', 'licence'], additionalProperties: false },
    // What was public once cannot be taken back.
    annotations: { readOnlyHint: false, destructiveHint: true, openWorldHint: true },
    _meta: { ui: { visibility } },
  },
]
