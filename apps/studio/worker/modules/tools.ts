export const MAX_PICTURES = 4
export const LICENCE = 'CC-BY-4.0'

/** What an MCP tool answers. */
export type ToolResult = {
  isError: boolean
  content: Array<{ type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }>
}

export const failed = (text: string): ToolResult => ({ isError: true, content: [{ type: 'text', text }] })
export const answered = (value: unknown): ToolResult => ({ isError: false, content: [{ type: 'text', text: JSON.stringify(value) }] })

/** What the AI learns when it connects. */
export const INSTRUCTIONS = `Build a room for Anify together with the user, live on the page they have open on their phone. Players later walk around in it. Speak the language of the user.

1. Call open. Give the user the link, and ask them to open it and to keep it on the screen: in the background the page stands still.
2. Call run to change the room. Work in small steps: change, look, change again. Five to ten runs are usually enough. Stop when the user is happy.
3. Before submit, tell the user that the room, its texts and the author's name become public under CC BY 4.0, and submit only after they agree. Ask which name to use as author. Never use an email address.

The code of run is the body of an async function. Between two runs the room stays as it is, but variables do not. In scope:
- THREE (all of three.js), RoundedBoxGeometry, mergeGeometries
- scene: the room, a THREE.Group. Metres, Y up, floor at y=0. Name the objects, so that you can find and change them later. Players stand inside and look around: build a floor, four walls and a ceiling, because everything that is missing is black. Make each wall, the ceiling and each piece of furniture a mesh of its own: the game gives every mesh one box to bump into, and players walk through a box that reaches around the spawn. Of the lights, only PointLight becomes part of the room: intensity in candela, usually 1 to 30, at most 100.
- room: its room.json { schemaVersion: 1, id, name: {zh, en}, description: {zh, en}, author, spawn: {position: [x, y, z], yaw}, noCollision }. Change its fields directly. id is lowercase words with hyphens. Write name (up to 80 characters) and description (up to 500) in Chinese and in English. The spawn is where the player's feet are; yaw 0 looks to -Z and 90 to -X. noCollision lists the first letters of the names of objects that players walk through.
- look({ from: [x, y, z], to: [x, y, z], fov, cover }): takes a photo for you, at most ${MAX_PICTURES} in one run. From outside the room, the walls and the ceiling on that side are left out. With cover: true it also becomes the picture of the room in the game, which submit needs.
- console.log. Use return to read any value.

run answers with value, error, logs, ms, the photos, and issues: what submit would refuse. Limits: 3 MB, 100,000 triangles, 25 materials, 4 lights, no transparency, no animation.`

const draft = { type: 'string', description: 'The ID that open returned.' }

export const TOOLS = [
  {
    name: 'open',
    description: 'Begin a new empty room, or continue a draft. Returns the draft, the link for the user, and the other drafts of the account. Drafts disappear after 30 days without a change.',
    inputSchema: { type: 'object', properties: { draft: { type: 'string', description: 'A draft to continue. Leave it out to begin a new room.' } }, additionalProperties: false },
  },
  {
    name: 'run',
    description: 'Run JavaScript in the room on the phone of the user. Returns its value, logs, error, photos and what is still wrong with the room.',
    inputSchema: { type: 'object', properties: { draft, code: { type: 'string' } }, required: ['draft', 'code'], additionalProperties: false },
  },
  {
    name: 'submit',
    description: 'Offer the finished room to the game, or renew what was offered before. It becomes public. Returns the address of the pull request. Call it only after the user agreed to the licence.',
    inputSchema: { type: 'object', properties: { draft, licence: { type: 'string', enum: [LICENCE] } }, required: ['draft', 'licence'], additionalProperties: false },
  },
]
