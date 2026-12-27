// The page of a world on the phone of the user.
import { publishedWorld } from '@anify/module-contract'
import { createEmptyWorldSource, type WorldSource } from '@anify/module-contract/check'
import { MAX_PICTURES, pictureIssues, publicationIssues } from '@anify/module-contract/publish-world'
import { signed } from '@anify/module-contract/room'
import { z } from 'zod'
import { GALLERY } from '../shared/gallery.ts'
import { fight } from './fight.ts'
import { address, chinese, inTurn, inWeb, reserve, start, store, unsaved, visit } from './live.ts'
import { base64, bytesOf, jpeg, type Source } from './pictures.ts'
import { show } from './view.ts'

const MAX_ISSUES = 40
/** That the player may choose at once, and how large each file may be. */
const [MAX_PHOTOS, MAX_PHOTO_BYTES] = [10, 30_000_000]
/** The finished world of this repository, which an installation may have replaced by its own worlds. */
const [example] = Object.values(import.meta.glob<WorldSource>('../../../worlds/lantern-bay/world.json', { eager: true, import: 'default' }))
const format = z.toJSONSchema(publishedWorld.shape.locales.shape.zh, { unrepresentable: 'any' })

let world: WorldSource = createEmptyWorldSource('my-world', '')
for (const { metadata } of Object.values(world.locales)) Object.assign(metadata.world!, { available: true })

const pictures = new Map<string, Uint8Array<ArrayBuffer>>()
/** What the page itself shows of each picture: data:, because a page inside a chat may not show blob:. */
const addresses = new Map<string, string>()
/** Which version of the draft each picture comes from. One without a version is not saved yet. */
let versions: Record<string, number> = {}

function put(path: string, bytes?: Uint8Array<ArrayBuffer>) {
  addresses.delete(path)
  pictures.delete(path)
  delete versions[path]
  if (!bytes) return
  pictures.set(path, bytes)
  addresses.set(path, `data:image/jpeg;base64,${base64(bytes)}`)
}
const addressOf = (path: string) => addresses.get(path) ?? (path.startsWith('/') ? `${address}/site${path}` : undefined)

async function load(path: string): Promise<Blob> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`${response.status}`)
  return response.blob()
}

async function restore(): Promise<number> {
  const response = await fetch(`${address}/draft`)
  if (response.status === 404) {
    show(world, addressOf, false)
    return 0
  }
  const saved = (await response.json()) as { version: number; world: WorldSource; pictures: Record<string, number> }
  const changed = Object.keys(saved.pictures).filter((path) => saved.pictures[path] !== versions[path])
  const files = await Promise.all(changed.map(async (path) => [path, await bytesOf(await load(`${address}/${path}`))] as const))
  for (const path of [...pictures.keys()]) if (!(path in saved.pictures)) put(path)
  for (const [path, bytes] of files) put(path, bytes)
  ;({ world, pictures: versions } = saved)
  tell(issuesOf(world).length)
  show(world, addressOf, false)
  return saved.version
}

/** Pictures that the website does not have. Players would see nothing there. */
function unknownPictures(value: unknown, found = new Set<string>()): Set<string> {
  if (typeof value === 'string') {
    if (/^\/(?!r2\/).*\.(?:avif|gif|jpe?g|png|svg|webp)$/i.test(value) && !GALLERY.some(({ path }) => path === value)) found.add(value)
  } else if (value !== null && typeof value === 'object') Object.values(value).forEach((entry) => unknownPictures(entry, found))
  return found
}
/** What keeps the world from being tried out. That needs no author yet. */
const issuesOf = (source: WorldSource) => [
  ...publicationIssues(source.worldId, signed(source), pictures),
  ...[...unknownPictures(source)].map((path) => `world.json: names ${path}, which is not in the gallery`),
]
const shortened = (issues: string[]) => (issues.length > MAX_ISSUES ? [...issues.slice(0, MAX_ISSUES), `… and ${issues.length - MAX_ISSUES} more`] : issues)

/** Offers the trial, or says how much is missing until then. */
function tell(count: number) {
  visit.hidden = count > 0
  document.querySelector<HTMLElement>('#left')!.textContent = count === 0 ? '' : chinese ? `还差 ${count} 处就能试玩` : `${count} to fix before you can try it`
}

async function keep(): Promise<string[]> {
  let issues: string[] = []
  try {
    const text = JSON.stringify(world)
    // What is saved is what the next run gets, so parts that both languages share come apart here.
    world = JSON.parse(text)
    issues = issuesOf(world)
    const form = new FormData()
    form.set('world', text)
    form.set('pictures', JSON.stringify([...pictures.keys()]))
    for (const [path, bytes] of pictures) if (!(path in versions)) form.append('file', new Blob([bytes]), path)
    versions = (await store<{ pictures: typeof versions }>(form)).pictures
  } catch (error) {
    issues.unshift(unsaved(String(error)))
  }
  tell(issues.length)
  // In Web the player gives the name of the author with the submission.
  if (!inWeb && !world.author) issues.push('world.json: author must not be empty. Submit needs it')
  try {
    show(world, addressOf, true)
  } catch (error) {
    issues.push(`The page could not show the world: ${error}`)
  }
  return shortened(issues)
}

/** What the code started, because it may forget to wait for it. */
let started: Promise<unknown>[] = []
const awaited = <Args extends unknown[], Result>(task: (...args: Args) => Promise<Result>) => (...args: Args) => {
  const result = task(...args)
  started.push(result)
  return result
}

async function picture(name: string, source: Source | null): Promise<string> {
  const path = `pictures/${name}.jpg`
  if (source === null) {
    put(path)
    return path
  }
  const bytes = await bytesOf(await jpeg(source))
  const [issue] = pictureIssues(path, bytes)
  if (issue) throw new Error(issue)
  put(path, bytes)
  return path
}

async function look(...paths: string[]) {
  const places = paths.map(reserve)
  await Promise.all(paths.map(async (path, at) => {
    const [own, from] = [pictures.get(path), addressOf(path)]
    const file = own ? new Blob([own]) : from && (await load(from).catch(() => undefined))
    if (!file) throw new Error(`There is no picture ${path}`)
    places[at](base64(await bytesOf(await jpeg(file))))
  }))
}

const add = document.querySelector<HTMLButtonElement>('#add')!
const dialog = document.querySelector('dialog')!
const choice = document.querySelector('input')!
const [cancel, choose] = ['#cancel', '#choose'].map((id) => document.querySelector<HTMLButtonElement>(id)!)
add.textContent = chinese ? '加照片' : 'Add photos'
document.querySelector('#ask')!.textContent = chinese
  ? '照片会缩小后放进这个世界。提交世界后，所有人都能看到并使用它们（CC BY 4.0）。只选你有权公开的照片，里面的人也要同意。'
  : 'The photos are made smaller and become part of this world. Once it is submitted, everybody can see and use them (CC BY 4.0). Choose only photos that you may publish, and ask the people in them.'
cancel.textContent = chinese ? '取消' : 'Cancel'
choose.textContent = chinese ? '我有权使用，选照片' : 'I have the right, choose'
add.onclick = () => dialog.showModal()
cancel.onclick = () => dialog.close()
choose.onclick = () => choice.click()
/** All of them or none, with the paths they got or a word for the reason. Call it only in turn. */
async function addPhotos(files: unknown): Promise<{ paths: string[] } | { error: 'too_many' | 'too_large' | 'unreadable' | 'full' | 'not_saved' }> {
  if (!Array.isArray(files) || !files.every((file) => file instanceof Blob && file.type !== 'image/svg+xml')) return { error: 'unreadable' }
  if (files.length > MAX_PHOTOS) return { error: 'too_many' }
  if (files.some(({ size }) => size > MAX_PHOTO_BYTES)) return { error: 'too_large' }
  if (pictures.size + files.length > MAX_PICTURES) return { error: 'full' }
  const photos: Uint8Array<ArrayBuffer>[] = []
  try {
    // One after the other, because each takes much memory until it is small.
    for (const file of files) photos.push(await bytesOf(await jpeg(file)))
  } catch (error) {
    return { error: error instanceof RangeError ? 'too_large' : 'unreadable' }
  }
  for (const again of [true, false]) {
    if (pictures.size + photos.length > MAX_PICTURES) return { error: 'full' }
    const paths = photos.map((bytes) => {
      let number = 1
      while (pictures.has(`pictures/photo-${number}.jpg`)) number += 1
      const path = `pictures/photo-${number}.jpg`
      put(path, bytes)
      return path
    })
    await keep()
    if (paths.every((path) => path in versions)) return { paths }
    for (const path of paths) put(path)
    // Most likely another page changed the draft meanwhile.
    if (again) await refresh().catch(() => undefined)
  }
  return { error: 'not_saved' }
}
choice.onchange = () => {
  const files = [...(choice.files ?? [])]
  choice.value = ''
  dialog.close()
  void inTurn(async () => {
    const added = await addPhotos(files)
    if ('paths' in added) add.textContent = chinese ? `已加 ${files.length} 张，告诉 AI 用在哪` : `Added ${files.length}, tell the AI where to use them`
    else if (added.error === 'too_many') add.textContent = chinese ? `一次最多加 ${MAX_PHOTOS} 张` : `At most ${MAX_PHOTOS} photos at once`
    else add.textContent = chinese ? '照片没加上，再试一次或换一张' : 'A photo could not be added, try again or choose another'
  })
}

visit.textContent = chinese ? '试玩' : 'Try it'
visit.href = `${import.meta.env.VITE_WEB_ORIGIN}/explore?world=${visit.dataset.draft}`
const refresh = start({
  restore,
  scope: () => {
    started = []
    return {
      world, format, gallery: GALLERY, example: structuredClone(example),
      picture: awaited(picture), look: awaited(look),
      fight: (enemyId: string, { level }: { level?: number } = {}) => fight(world.locales.zh.metadata, enemyId, level),
    }
  },
  async finish(error) {
    const failed = (await Promise.allSettled(started)).flatMap((result) => (result.status === 'rejected' ? [String(result.reason)] : []))
    return [...failed.filter((reason) => !error?.includes(reason)), ...await keep()]
  },
  check: async () => {
    const issues = issuesOf(world)
    tell(issues.length)
    return shortened(issues)
  },
  photos: addPhotos,
})
