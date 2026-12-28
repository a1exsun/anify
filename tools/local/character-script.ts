// What the fixed replies make of a character: a whole card and its portrait after the first message, and another greeting after the second.
// The card follows packages/module-contract/src/character.ts, and the acceptance test submits it through the real Studio.

export type Call = { zh: string; en: string; name: string; input: object };

export const CARDS: Call[][] = [[
  {
    zh: '我先写一版名片',
    en: 'Let me write a first card',
    name: 'edit_card',
    input: {
      id: 'lamp-keeper',
      age: 34,
      name: { zh: '沈灯', en: 'Shen Deng' },
      title: { zh: '最后一座灯塔的看守', en: 'Keeper of the last lighthouse' },
      description: { zh: '每晚点亮一盏没有船需要的灯。口袋里还留着一把旧房子的钥匙。', en: 'Lights a lamp every night that no ship needs. Still carries the key of an old house.' },
      greeting: { zh: '台阶很滑，扶着墙。你是来看灯的，还是来躲雨的？', en: 'The steps are wet, so hold on to the wall. Are you here for the lamp, or for the roof?' },
      persona: 'You are Shen Deng, 34, and you keep a lighthouse that no ship has needed for years. You want one night off, and you are afraid of what the dark bay looks like without the lamp. You talk in short sentences, joke about the stairs and avoid the question who paid you last. "Mind the third step. It lies." You do not know what is beyond the bay, and you say so.',
    },
  },
  {
    zh: '接着画一张立绘：深蓝色大衣，手里提着灯',
    en: 'Now the portrait: a dark blue coat and a lamp in one hand',
    name: 'draw_portrait',
    input: { description: 'An adult lighthouse keeper of 34 years, slim, short black hair, a long dark blue coat, a brass lamp in one hand, calm, painted in soft colours.' },
  },
], [
  {
    zh: '换一句更冷淡的见面第一句',
    en: 'A cooler first sentence',
    name: 'edit_card',
    input: { greeting: { zh: '灯九点亮，不等人。', en: 'The lamp goes on at nine. It waits for nobody.' } },
  },
]];
