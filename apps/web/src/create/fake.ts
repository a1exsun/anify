// Only for the first look at the pages. The conversation, the connection and the issues of a room replace it.
import type { Turn } from './RoomEditor';

const flag = (name: string) => new URLSearchParams(window.location.search).has(name);

export const fakeConnection = () => flag('none') ? undefined : 'OpenAI';

export const fakeProblems = () => flag('issues') ? ['房间还没有封面图', '还缺英文名字'] : [];

export const fakeTurns = (): Turn[] => [
  { id: '1', from: 'player', text: '我想要一间粉色的卧室，窗外有樱花' },
  { id: '2', from: 'ai', text: '好，先搭墙和窗，床靠左边。看着合适我再加小物件。' },
  { id: '3', from: 'step', text: '搭好了墙、地板和窗', done: true },
  { id: '4', from: 'step', text: '摆好了床和圆地毯', done: true },
  { id: '5', from: 'step', text: '正在摆梳妆台', done: false },
];
