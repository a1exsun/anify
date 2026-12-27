// Shows a world as its players will know it. It may be unfinished anywhere, so nothing here relies on its form.
import type { WorldSource } from '@anify/module-contract/check'
import { chinese } from './live.ts'

type Entry = Record<string, unknown>
const record = (value: unknown) => (value !== null && typeof value === 'object' ? value : {}) as Entry
const list = (value: unknown) => (Array.isArray(value) ? value.map(record) : [])
const text = (value: unknown) => (typeof value === 'string' || typeof value === 'number' ? String(value) : '')

function element(name: string, props: Entry = {}, ...children: (Node | string)[]): HTMLElement {
  const node = Object.assign(document.createElement(name), props)
  node.append(...children.filter((child) => child !== ''))
  return node
}
function drawn(name: string, attributes: Entry, content = ''): SVGElement {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, String(value))
  node.textContent = content
  return node
}

function image(source: unknown, address: (path: string) => string | undefined, props: Entry = {}): HTMLElement | '' {
  const src = address(text(source))
  if (!src) return ''
  const node = element('img', { alt: '', src, ...props })
  node.onerror = () => node.remove()
  return node
}

function map(areas: Entry[]): SVGElement {
  const at = ({ mapX, mapY }: Entry) => [Number(mapX) || 0, Number(mapY) || 0]
  const [xs, ys] = [0, 1].map((axis) => areas.map((area) => at(area)[axis]))
  const [left, top] = [Math.min(0, ...xs) - 8, Math.min(0, ...ys) - 8]
  const svg = drawn('svg', { viewBox: [left, top, Math.max(100, ...xs) + 8 - left, Math.max(100, ...ys) + 12 - top].join(' '), role: 'img', 'aria-label': areas.map(({ name }) => text(name)).join(', ') })
  for (const area of areas) {
    for (const other of areas.filter(({ id }) => Array.isArray(area.connectedAreas) && area.connectedAreas.includes(id))) {
      const [[x1, y1], [x2, y2]] = [at(area), at(other)]
      svg.append(drawn('line', { x1, y1, x2, y2 }))
    }
  }
  for (const area of areas) {
    const [x, y] = at(area)
    svg.append(drawn('circle', { cx: x, cy: y, r: 2.4, class: area.type === 'town' ? 'town' : 'wild' }), drawn('text', { x, y: y + 7.5 }, text(area.name)))
  }
  return svg
}

/** The parts of the page in their order, each with what it shows and how. */
function parts({ metadata, campaigns }: Entry, address: (path: string) => string | undefined) {
  const { world, areas, characters, enemies, quests, items, equipment, grimoire } = record(metadata)
  const { name, description, coverImage, prologue } = record(world)
  const { pictures, opening } = record(prologue)
  const { narrative, choices } = record(opening)
  const cards = (entries: unknown, card: (entry: Entry) => (Node | string)[], className = '') =>
    list(entries).length ? [element('ul', { className }, ...list(entries).map((entry) => element('li', {}, ...card(entry))))] : []
  const described = (title: unknown, about: unknown, small = '') =>
    element('div', {}, element('h3', {}, text(title)), small && element('p', { className: 'soft' }, small), element('p', {}, text(about)))
  const goods = [...list(items), ...list(equipment)]
  return [
    ['', { name, description, coverImage }, () => [
      image(coverImage, address, { id: 'cover' }),
      element('h1', {}, text(name) || (chinese ? '还没有名字的世界' : 'A world without a name')),
      element('p', {}, text(description)),
    ]],
    [chinese ? '开场' : 'Opening', { pictures, opening }, () => [
      ...cards(pictures, (entry) => [image(entry.image, address), element('p', {}, text(entry.text))], 'strip'),
      ...(narrative ? [element('p', {}, text(narrative))] : []),
      ...(Array.isArray(choices) ? [element('ul', {}, ...choices.map((choice) => element('li', {}, text(choice))))] : []),
    ]],
    [chinese ? '地图' : 'Map', areas, () => (list(areas).length ? [map(list(areas))] : [])],
    [chinese ? '人物' : 'People', characters, () => cards(characters, (entry) => [image(entry.portrait, address), described(entry.name, entry.description, text(entry.title))])],
    [chinese ? '故事' : 'Story', campaigns, () => cards(campaigns, (entry) => [described(entry.title, entry.summary)])],
    [chinese ? '任务' : 'Quests', quests, () => cards(quests, (entry) => [described(entry.name, entry.description)])],
    [chinese ? '敌人' : 'Enemies', enemies, () => cards(enemies, (entry) => [image(entry.portrait, address), described(entry.name, entry.description, `${chinese ? '等级' : 'Level'} ${text(entry.level)} · ${chinese ? '生命' : 'Health'} ${text(entry.health)}`)])],
    [chinese ? '物品' : 'Items', goods, () => cards(goods, (entry) => [described(`${/[/.]/.test(text(entry.icon)) ? '' : text(entry.icon)} ${text(entry.name)}`, entry.description)])],
    [chinese ? '技能' : 'Skills', grimoire, () => cards(grimoire, (entry) => [described(entry.name, entry.description)])],
  ] as [title: string, data: unknown, show: () => (Node | string)[]][]
}

const main = document.querySelector('main')!
let before: string[] = []

/** `address` says where a picture can be loaded, and changes when the picture does. With `follow` the page moves to the first part that changed. */
export function show(world: WorldSource, address: (path: string) => string | undefined, follow: boolean) {
  const shown = parts(record(record(world.locales)[chinese ? 'zh' : 'en']), address)
  const now = shown.map(([, data]) => JSON.stringify(data, (_, value) => (typeof value === 'string' ? address(value) ?? value : value)) ?? '')
  let first: Element | undefined
  for (const [at, [title, , content]] of shown.entries()) {
    if (now[at] === before[at]) continue
    const children = content().filter((child) => child !== '')
    const section = element('section', { hidden: children.length === 0, className: follow ? 'new' : '' }, title && element('h2', {}, title), ...children)
    if (main.children[at]) main.children[at].replaceWith(section)
    else main.append(section)
    if (children.length) first ??= section
  }
  before = now
  if (follow) first?.scrollIntoView({ behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
}
