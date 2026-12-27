/** Kind, width and height from the header of a picture, or nothing when it is none of these. Of a WebP also whether it can be transparent. */
export function readPicture(bytes: Uint8Array): { kind: 'PNG' | 'JPEG' | 'WebP'; size: [number, number]; alpha?: boolean } | undefined {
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
  const sized = (width: number, height: number, alpha: boolean) => ({ kind: 'WebP' as const, size: [width, height] as [number, number], alpha });
  const chunk = data.getUint32(12);
  if (chunk === 0x56503820) return sized(data.getUint16(26, true) & 0x3fff, data.getUint16(28, true) & 0x3fff, false);
  if (chunk === 0x5650384c) return sized((data.getUint32(21, true) & 0x3fff) + 1, (data.getUint32(21, true) >> 14 & 0x3fff) + 1, (data.getUint8(24) & 0x10) !== 0);
  // Three bytes each.
  if (chunk === 0x56503858) return sized((data.getUint32(24, true) & 0xffffff) + 1, (data.getUint32(26, true) >>> 8) + 1, (data.getUint8(20) & 0x10) !== 0);
  return undefined;
}
