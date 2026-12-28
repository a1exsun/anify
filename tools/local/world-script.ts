// What the fixed replies write: a small adventure in four runs after the first message, and the photo that the player added after
// the second. The code follows the guide for worlds in apps/studio/worker/modules/tools.ts, and studio.test.ts runs it in the real page.

import { GALLERY } from '../../apps/studio/shared/gallery.ts';
import type { Run } from './room-script.ts';

const GIRL = GALLERY.find(({ shows }) => shows.startsWith('A forest girl from the front'))!.path;

const BOTH = `const both = (write) => {
  for (const [language, locale] of Object.entries(world.locales)) write(locale.metadata, (zh, en) => language === 'zh' ? zh : en, locale)
}
const attributes = { perception: 8, agility: 8, strength: 8, intelligence: 8, charisma: 8 }
`;

export const RUNS: Run[][] = [[
  {
    zh: '先定下故事和地图',
    en: 'First the story and the map',
    code: `${BOTH}
world.worldId = 'windmill-valley'
both((metadata, text) => {
  const place = { icon: '', unlocked: true, realmId: 'windmill-valley', regionId: 'valley' }
  Object.assign(metadata.world, {
    id: 'windmill-valley',
    name: text('风车谷', 'Windmill Valley'),
    description: text('山谷里的风停了七天，磨坊不再转动。有人说，风是被谁藏起来了。', 'For seven days no wind has blown in the valley, and the mill stands still. Some say that somebody has hidden the wind.'),
  })
  metadata.realms = [{ id: 'windmill-valley', name: metadata.world.name, description: metadata.world.description, icon: '', accessible: true, connectedRealms: [], requirements: [], defaultAreaId: 'mill-village', mapX: 50, mapY: 50 }]
  metadata.regions = [{ id: 'valley', name: text('山谷', 'The Valley'), realmId: 'windmill-valley', unlocked: true, requirements: [], defaultAreaId: 'mill-village', mapX: 50, mapY: 50 }]
  metadata.areas = [
    { ...place, id: 'mill-village', name: text('磨坊村', 'Mill Village'), type: 'town', dangerLevel: 0, mapX: 25, mapY: 70, connectedAreas: ['silent-ridge'] },
    { ...place, id: 'silent-ridge', name: text('无风岭', 'Silent Ridge'), type: 'adventure', dangerLevel: 1, mapX: 75, mapY: 25, connectedAreas: ['mill-village'] },
  ]
})`,
  },
  {
    zh: '写两个住在村里的人',
    en: 'Two people who live in the village',
    code: `${BOTH}
both((metadata, text) => {
  metadata.characters = [
    { id: 'miller', name: text('老磨', 'Old Grist'), title: text('磨坊主', 'The Miller'), description: text('守了四十年磨坊，听风就知道明天的天气。', 'He has kept the mill for forty years and hears tomorrow’s weather in the wind.'), personality: text('话少，心软。', 'Says little and has a soft heart.'), backstory: text('风停的前一晚，他听见岭上有人唱歌。', 'The night before the wind stopped, he heard somebody sing on the ridge.'), portrait: '/assets/characters/odo.webp', role: 'quest-giver', location: 'mill-village', baseFavorability: 10, greeting: text('听见了吗？什么都没有。', 'Do you hear that? Nothing at all.'), attributes },
    { id: 'kite-maker', name: text('鸢', 'Kestrel'), title: text('做风筝的人', 'The Kite Maker'), description: text('她的风筝挂满屋檐，一只也飞不起来。', 'Her kites hang from every roof, and not one can fly.'), personality: text('好奇，嘴快。', 'Curious and quick to speak.'), backstory: text('她想上岭去看看，只是缺个同伴。', 'She would climb the ridge at once if only somebody came along.'), portrait: '${GIRL}', role: 'companion', location: 'mill-village', baseFavorability: 20, greeting: text('你要上岭？带上我。', 'Up the ridge? Take me with you.'), attributes },
  ]
})`,
  },
  {
    zh: '加上敌人和第一个任务',
    en: 'An enemy and the first quest',
    code: `${BOTH}
both((metadata, text, locale) => {
  metadata.enemies = [{ id: 'dust-imp', name: text('尘魔', 'Dust Imp'), description: text('没有风，灰尘就自己站了起来。', 'Without any wind, the dust has begun to stand up by itself.'), level: 1, health: 20, attributes: { perception: 5, agility: 5, strength: 5, intelligence: 5, charisma: 5 }, abilities: [], drops: [], experience: 10, gold: 5 }]
  metadata.areas.find(({ id }) => id === 'silent-ridge').encounterEnemyIds = ['dust-imp']
  metadata.quests = [{ id: 'clear-the-ridge', name: text('岭上的灰', 'Dust on the Ridge'), description: text('老磨请你赶走岭上的尘魔。', 'Old Grist asks you to drive the dust imp from the ridge.'), category: 'main', level: 1, giver: 'miller', location: 'silent-ridge', objectives: [{ id: 'beat-the-imp', description: text('打败一只尘魔', 'Defeat a dust imp'), type: 'kill', target: 'dust-imp', count: 1 }], rewards: [{ type: 'gold', amount: 20 }], completionConditions: [{ type: 'enemy_defeated', target: 'dust-imp', count: 1 }] }]
  locale.campaigns = [{
    id: 'the-hidden-wind', title: text('被藏起来的风', 'The Hidden Wind'), order: 1,
    summary: text('找到风，让磨坊重新转起来。', 'Find the wind and let the mill turn again.'),
    worldview: text('山谷靠风吃饭。风有自己的脾气，也听得懂歌。', 'The valley lives by its wind, which has a temper of its own and understands songs.'),
    presetStory: text('风被一首摇篮曲哄睡在岭上的石洞里。', 'A lullaby has put the wind to sleep in a cave on the ridge.'),
    presetCharacters: [],
    tasks: [{ id: 'wake-the-wind', title: text('叫醒风', 'Wake the Wind'), objective: text('在岭上找到睡着的风。', 'Find the sleeping wind on the ridge.'), locationAreaId: 'silent-ridge', completionFlagKey: 'wind-awake', gmGuidance: text('玩家想出任何温柔的办法都可以叫醒它。', 'Any gentle way that the player thinks of may wake it.') }],
  }]
})
return fight('dust-imp', { level: 1 })`,
  },
  {
    zh: '画一张封面',
    en: 'A picture for the cover',
    code: `const blades = [0, 90, 180, 270].map((turn) => \`<path d="M0 0 L14 -150 L50 -140 Z" transform="rotate(\${turn + 20})" fill="#fff4dc"/>\`).join('')
const cover = await picture('cover', \`<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="800" viewBox="0 0 1200 800">
  <defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#5b6fa8"/><stop offset="1" stop-color="#f6c89b"/></linearGradient></defs>
  <rect width="1200" height="800" fill="url(#sky)"/>
  <circle cx="900" cy="330" r="70" fill="#fff0c9"/>
  <path d="M0 560 Q300 380 620 540 T1200 470 V800 H0 Z" fill="#6c7f5c"/>
  <path d="M0 680 Q420 540 800 660 T1200 640 V800 H0 Z" fill="#46583f"/>
  <path d="M345 620 L375 350 H465 L495 620 Z" fill="#8a5a44"/>
  <path d="M365 355 L420 295 L475 355 Z" fill="#5a3a30"/>
  <g transform="translate(420 365)">\${blades}</g>
</svg>\`)
for (const { metadata } of Object.values(world.locales)) metadata.world.coverImage = cover
await look(cover)`,
  },
], [
  {
    zh: '看看你的照片，把它放进村子里',
    en: 'A look at your photo, which now shows the village',
    code: `await look('pictures/photo-1.jpg')
for (const { metadata } of Object.values(world.locales)) metadata.areas.find(({ id }) => id === 'mill-village').backgroundUrl = 'pictures/photo-1.jpg'`,
  },
]];
