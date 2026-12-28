// Turns whatever the AI draws and the user picks into a small JPEG file.
import { MAX_PICTURE_BYTES, MAX_PICTURE_SIDE } from '@anify/module-contract/publish-world'

/** Enough for the largest photo of an iPhone. The memory of a phone ends not far above. */
const MAX_PIXELS = 64_000_000

type Drawable = HTMLCanvasElement | OffscreenCanvas | HTMLImageElement | ImageBitmap
export type Source = Drawable | Blob | string

/** On white, because JPEG has no transparency. */
function paint(source: Drawable, scale: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  const [width, height] = source instanceof HTMLImageElement ? [source.naturalWidth, source.naturalHeight] : [source.width, source.height]
  if (!width || !height) throw new Error('The picture has no size')
  canvas.width = Math.max(1, Math.round(width * scale))
  canvas.height = Math.max(1, Math.round(height * scale))
  const context = canvas.getContext('2d')!
  context.drawImage(source, 0, 0, canvas.width, canvas.height)
  // Otherwise an image of which the browser draws nothing would become a white picture without a word.
  if (source instanceof HTMLImageElement && context.getImageData(0, 0, canvas.width, canvas.height).data.every((value) => value === 0)) throw new Error('The picture is empty: nothing in it can be seen')
  context.globalCompositeOperation = 'destination-over'
  context.fillStyle = '#fff'
  context.fillRect(0, 0, canvas.width, canvas.height)
  return canvas
}
const fitting = ({ width, height }: { width: number; height: number }) => Math.min(1, MAX_PICTURE_SIDE / Math.max(width, height))

/** Gives an SVG a size, which browsers otherwise choose differently. */
function sized(text: string): Blob {
  const root = new DOMParser().parseFromString(text, 'image/svg+xml').documentElement
  if (!(root instanceof SVGSVGElement)) throw new Error('The text is no SVG. It must be well-formed and begin with <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 800 600">')
  const { width, height } = root.viewBox.baseVal ?? {}
  if (width && height) {
    const scale = 1024 / Math.max(width, height)
    root.setAttribute('width', String(width * scale))
    root.setAttribute('height', String(height * scale))
  }
  return new Blob([new XMLSerializer().serializeToString(root)], { type: 'image/svg+xml' })
}

async function decode(blob: Blob): Promise<HTMLImageElement> {
  const image = new Image()
  // Files are read as data, because a canvas that shows an SVG from a blob: address cannot be read in every browser.
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const unreadable = new Error('This browser cannot read the picture')
  // The size is known before the pixels take their memory.
  await new Promise((resolve, reject) => Object.assign(image, { onload: resolve, onerror: () => reject(unreadable), src: data }))
  if (image.naturalWidth * image.naturalHeight > MAX_PIXELS) throw new RangeError(`The picture has more than ${MAX_PIXELS} pixels`)
  await image.decode().catch(() => Promise.reject(unreadable))
  return image
}

/** A JPEG file within the limits of a world. */
export async function jpeg(source: Source): Promise<Blob> {
  // A canvas at once, because one of three.js is empty as soon as the browser has shown it.
  let canvas: HTMLCanvasElement
  if (typeof source === 'string' || source instanceof Blob) {
    const image = await decode(typeof source === 'string' ? sized(source) : source.type === 'image/svg+xml' ? sized(await source.text()) : source)
    canvas = paint(image, fitting({ width: image.naturalWidth, height: image.naturalHeight }))
  } else canvas = paint(source, fitting(source))
  for (let small = canvas; ; small = paint(small, 0.8)) {
    const file = await new Promise<Blob | null>((resolve) => small.toBlob(resolve, 'image/jpeg', 0.85))
    if (!file) throw new Error('This browser cannot save the picture')
    if (file.size <= MAX_PICTURE_BYTES) return file
  }
}

export const bytesOf = async (file: Blob) => new Uint8Array(await file.arrayBuffer())

export function base64(bytes: Uint8Array): string {
  let text = ''
  for (const byte of bytes) text += String.fromCharCode(byte)
  return btoa(text)
}
