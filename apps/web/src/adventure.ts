import { act, availableChoices, parseAdventure, startAdventure, type Action, type Save } from '@anify-open/core'
import source from '@anify-open/starter' with { type: 'json' }
import { backUp, load, saveKey, store } from './store.ts'

const adventure = parseAdventure(source)
const game = document.getElementById('game')!
const bar = document.getElementById('choice') as HTMLFormElement
const confirmButton = bar.querySelector('button')!
const restartDialog = document.getElementById('restart') as HTMLDialogElement
const names = new Map(adventure.items.map((item) => [item.id, item.name]))

// Some privacy settings make even reading the property throw.
let storage: Storage | null = null
try {
  storage = localStorage
} catch {}

/** The progress of this page once it could not be stored, and the stored text it went on from. */
let unsaved: { save: Save; base: string | null; conflict: boolean } | null = null

function newSeed(): number {
  const wanted = new URLSearchParams(location.search).get('seed')
  return wanted !== null && /^\d{1,9}$/.test(wanted) ? Number(wanted) : crypto.getRandomValues(new Uint32Array(1))[0]!
}

function element<K extends keyof HTMLElementTagNameMap>(tag: K, text = '', ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag)
  node.append(text, ...children)
  return node
}

function radio(name: string, text: string, pick: () => void) {
  const input = element('input')
  input.type = 'radio'
  input.name = name
  input.autocomplete = 'off' // or the browser marks it again on return, without the change event that arms the button
  input.addEventListener('change', pick)
  return { input, label: element('label', '', input, text) }
}

let confirmed: (() => void) | null = null

/**
 * Nothing moves the story on but this one button, which never leaves the bottom edge. Every draw disarms it until a
 * choice is made elsewhere, so repeated taps on one spot take at most one step, however slow they are.
 */
function arm(press: (() => void) | null, text = '确定') {
  confirmed = press
  confirmButton.disabled = !press
  confirmButton.textContent = text
}

function option(text: string, press: () => void) {
  const { input, label } = radio('choice', text, () => arm(press))
  input.setAttribute('form', bar.id)
  return label
}

function section(title: string, ...children: Node[]) {
  const heading = element('h2', title)
  heading.tabIndex = -1
  return element('section', '', heading, ...children)
}

function keep(save: Save) {
  const found = storage?.getItem(saveKey(adventure)) ?? null
  const base = unsaved ? unsaved.base : found
  // While this page could not store, another tab may have. Whatever it left there is not replaced from here.
  const conflict = found !== base
  unsaved = storage && !conflict && store(storage, adventure, save) ? null : { save, base, conflict }
  draw(save)
}

const focusHeading = () => game.querySelector('h2')?.focus()

const current = () => unsaved ? { state: 'ready' as const, save: unsaved.save } : storage ? load(storage, adventure) : { state: 'empty' as const }

function perform(action: Action) {
  // Another tab may have moved on. The rules refuse an action made for an older turn.
  const loaded = current()
  if (loaded.state !== 'ready') {
    open()
    return focusHeading()
  }
  const next = act(adventure, loaded.save, action)
  if (next === loaded.save) draw(next)
  else keep(next)
  if (action.type === 'equip' || action.type === 'unequip') document.getElementById(`item-${action.item}`)?.focus()
  else focusHeading()
}

function restart() {
  keep(startAdventure(adventure, newSeed()))
  focusHeading()
}

function askRestart({ seed, turn }: Save) {
  restartDialog.returnValue = '' // Escape keeps the answer given last time
  restartDialog.onclose = () => {
    if (restartDialog.returnValue !== 'restart') return
    // Another tab may have started over already. That progress was not what the player agreed to clear.
    const loaded = current()
    if (loaded.state === 'ready' && loaded.save.seed === seed && loaded.save.turn === turn) restart()
    else open()
  }
  restartDialog.showModal()
}

function drawBlocked(reason: 'damaged' | 'other-version', problem = '') {
  const text = reason === 'damaged'
    ? '这份存档已损坏，无法继续。原内容没有改动。'
    : '这份存档来自其他版本，当前页面无法读取。原内容没有改动。'
  const notice = element('p', problem)
  notice.role = 'status'
  game.replaceChildren(section('无法读取存档', element('p', text), notice))
  arm(() => {
    // Another tab may have started over already. That progress must not be replaced.
    if (current().state !== 'blocked') {
      open()
      focusHeading()
    } else if (backUp(storage!, adventure)) restart()
    else drawBlocked(reason, '备份失败，原存档仍在。请先清理浏览器的存储空间。')
  }, '备份原存档，重新开始')
}

const questText = { open: '尚未接受', active: '进行中', complete: '已完成，奖励待领取', rewarded: '已完成，奖励已领取' }

function draw(save: Save) {
  const scene = adventure.scenes.find(({ id }) => id === save.scene)!
  const choices = availableChoices(adventure, save)
  const { turn, roll } = save

  const status = element('p', !unsaved ? '进度已保存在这个浏览器里。'
    : unsaved.conflict ? '浏览器里的存档已被其他页面改动，本页没有覆盖它。本页进度只保留在当前页面，刷新后会丢失，并改用浏览器里的存档。'
      : '无法写入浏览器存储。进度只保留在当前页面，刷新后会丢失。')
  status.id = 'saved'
  status.dataset.state = unsaved ? 'failed' : ''

  const story = section(scene.title)
  if (unsaved) story.append(status) // a warning at the bottom of the page would be missed
  if (roll) {
    const bonus = roll.bonus > 0 ? ` + 装备 ${roll.bonus} = ${roll.die + roll.bonus}` : ''
    const result = element('p', `D20 掷出 ${roll.die}${bonus}，难度 ${roll.difficulty}。`)
    result.id = 'roll'
    result.dataset.state = roll.success ? 'ok' : 'failed'
    story.append(result)
  }
  story.append(element('p', scene.text))
  const actions = element('fieldset', '', element('legend', '选择下一步'))
  for (const { id, label, check } of choices) {
    actions.append(option(check ? `${label}（D20，难度 ${check.difficulty}）` : label, () => perform({ type: 'choose', choice: id, turn })))
  }
  if (save.quest === 'complete') actions.append(option('领取奖励', () => perform({ type: 'claim', turn })))
  else if (choices.length === 0) actions.append(option('再玩一次', () => askRestart(save)))
  story.append(actions)

  const { title, goal, reward } = adventure.quest
  const rewards = reward.map(({ item, count }) => `${names.get(item)} × ${count}`).join('、')
  const quest = section(`任务：${title}`, element('p', goal), element('p', `状态：${questText[save.quest]}。奖励：${rewards}。`))
  quest.id = 'quest'

  const bag = section('物品')
  bag.id = 'bag'
  if (save.items.length === 0) bag.append(element('p', '还没有物品。'))
  else bag.append(element('ul', '', ...save.items.map(({ item: id, count }) => {
    const item = adventure.items.find((entry) => entry.id === id)!
    const row = element('li', '', element('p', '', element('strong', `${item.name} × ${count}`), element('br'), item.description + (item.slot ? `装备后检定 +${item.bonus}。` : '')))
    if (item.slot) {
      // Two fixed places, not one toggle: a repeated tap asks for the same thing again.
      const worn = save.equipped.includes(id)
      const wear = element('fieldset', '', element('legend', '穿戴'))
      for (const [text, type, chosen] of [['装备', 'equip', worn], ['卸下', 'unequip', !worn]] as const) {
        const { input, label } = radio(`wear-${id}`, text + item.name, () => perform({ type, item: id, turn }))
        input.checked = chosen
        if (chosen) input.id = `item-${id}`
        wear.append(label)
      }
      row.append(wear)
    }
    return row
  })))

  const seed = element('p', `骰子种子：${save.seed}。种子和选择相同，结果就相同。`)
  const about = section('本地存档', ...(unsaved ? [] : [status]), seed)
  about.append(element('p', '', Object.assign(element('a', '返回工程验证页'), { href: '/' })))

  game.replaceChildren(story, quest, bag, about)
  arm(null)
}

function open() {
  const loaded = storage ? load(storage, adventure) : { state: 'empty' as const }
  if (loaded.state === 'ready') draw(loaded.save)
  else if (loaded.state === 'blocked') drawBlocked(loaded.reason)
  else keep(startAdventure(adventure, newSeed()))
}

bar.addEventListener('submit', (event) => {
  event.preventDefault()
  confirmed?.()
})
document.getElementById('title')!.textContent = adventure.title
addEventListener('storage', (event) => {
  // Shows what another tab saved. A save that is gone is not shown, since opening then would write a new one from here.
  if (!unsaved && event.key === saveKey(adventure) && current().state !== 'empty') open()
})
open()
