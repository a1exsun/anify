/** Kind, width and height from the header of a picture, or nothing when it is none of these. */
export function readPicture(bytes: Uint8Array): { kind: 'PNG' | 'JPEG' | 'WebP'; size: [number, number] } | undefined {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  try {
    if (data.getUint32(0) === 0x89504e47 && data.getUint32(4) === 0x0d0a1a0a) return { kind: 'PNG', size: [data.getUint32(16), data.getUint32(20)] };
    if (data.getUint32(0) === 0x52494646 && data.getUint32(8) === 0x57454250) return webpSize(data);
    if (data.getUint16(0) !== 0xffd8) return undefined;
    for (let at = 2; data.getUint8(at) === 0xff;) {
      const marker = data.getUint8(at + 1);
      if (marker === 0xff) { at += 1; continue; }
      // The frame header, whose number says how the picture is compressed. C4, C8 and CC are other tables.
      if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) return { kind: 'JPEG', size: [data.getUint16(at + 7), data.getUint16(at + 5)] };
      at += 2 + data.getUint16(at + 2);
    }
  } catch { /* The file ends inside its header. */ }
  return undefined;
}

/** By the name of the first chunk: lossy, lossless or extended. */
function webpSize(data: DataView): ReturnType<typeof readPicture> {
  const sized = (width: number, height: number) => ({ kind: 'WebP' as const, size: [width, height] as [number, number] });
  const chunk = data.getUint32(12);
  if (chunk === 0x56503820) return sized(data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff);
  if (chunk === 0x5650384c) return sized((data.getUint32(21, true) & 0x3fff) + 1, (data.getUint32(21, true) >> 14 & 0x3fff) + 1);
  // Three bytes each.
  if (chunk === 0x56503858) return sized((data.getUint32(24, true) & 0xffffff) + 1, (data.getUint32(26, true) >>> 8) + 1);
  return undefined;
}

export type Chunk = { name: string; data: Uint8Array };

/** The parts of a WebP, or nothing when their lengths do not fill the file. */
export function webpChunks(bytes: Uint8Array): Chunk[] | undefined {
  const data = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 12 || readName(bytes, 0) !== 'RIFF' || readName(bytes, 8) !== 'WEBP' || data.getUint32(4, true) + 8 !== bytes.length) return undefined;
  const chunks: Chunk[] = [];
  let at = 12;
  while (at + 8 <= bytes.length) {
    const end = at + 8 + data.getUint32(at + 4, true);
    if (end > bytes.length) return undefined;
    chunks.push({ name: readName(bytes, at), data: bytes.subarray(at + 8, end) });
    // Each begins at an even place.
    at = end + (end & 1);
  }
  return at === bytes.length ? chunks : undefined;
}
const readName = (bytes: Uint8Array, at: number) => String.fromCharCode(...bytes.subarray(at, at + 4));

/** The other way round. */
export function webpOf(chunks: Chunk[]): Uint8Array<ArrayBuffer> {
  const length = chunks.reduce((sum, { data }) => sum + 8 + data.length + (data.length & 1), 12);
  const bytes = new Uint8Array(length);
  const view = new DataView(bytes.buffer);
  const write = (at: number, name: string, size: number) => {
    for (let index = 0; index < 4; index += 1) bytes[at + index] = name.charCodeAt(index);
    view.setUint32(at + 4, size, true);
  };
  write(0, 'RIFF', length - 8);
  write(8, 'WEBP', 0);
  let at = 12;
  for (const { name, data } of chunks) {
    write(at, name, data.length);
    bytes.set(data, at + 8);
    at += 8 + data.length + (data.length & 1);
  }
  return bytes;
}
