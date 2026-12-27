/** Where the figure stands, as parts of the whole picture from 0 to 1. */
export interface Figure {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type PortraitProblem =
  /** The background is not transparent. The picture can not be used. */
  | 'opaque'
  /** Over 1 MB or higher than 1536. The picture can not be used. */
  | 'large'
  /** The figure is not even half as high as the picture, or there is none. */
  | 'small'
  /** The figure goes on beyond the left or right edge. */
  | 'cropped';

const MAX_BYTES = 1024 * 1024;
const MAX_HEIGHT = 1536;
/** An edge is never quite clear after the compression. */
const CLEAR = 16;

/** Looks at a new portrait. It stays as the service made it, because an iPhone can not write a webp, and pages leave out what is around the figure. */
export async function measurePortrait(picture: Blob): Promise<{ figure: Figure | null; problem: PortraitProblem | null }> {
  const image = await createImageBitmap(picture);
  const { width, height } = image;
  if (picture.size > MAX_BYTES || height > MAX_HEIGHT) return { figure: null, problem: 'large' };
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const filled = (x: number, y: number) => data[(y * width + x) * 4 + 3]! > CLEAR;
  if (filled(0, 0) || filled(width - 1, 0) || filled(0, height - 1) || filled(width - 1, height - 1)) return { figure: null, problem: 'opaque' };

  let [left, top, right, bottom] = [width, height, 0, 0];
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      if (!filled(x, y)) continue;
      left = Math.min(left, x);
      right = Math.max(right, x + 1);
      top = Math.min(top, y);
      bottom = y + 1;
    }
  }
  if (!right) return { figure: null, problem: 'small' };
  return {
    figure: { x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height },
    problem: left === 0 || right === width ? 'cropped' : bottom - top < height / 2 ? 'small' : null,
  };
}
