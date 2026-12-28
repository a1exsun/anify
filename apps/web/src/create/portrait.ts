import type { Area } from '@anify/module-contract/character';
import { MAX_PORTRAIT_BYTES, MAX_PORTRAIT_HEIGHT, MAX_PORTRAIT_WIDTH } from '@anify/module-contract/character-limits';

import { faceIn, portraitPart } from '../lib/portrait-part.ts';
import { drawPicture, PictureError, type PictureConnection } from './image.ts';

/** What the picture still is good for. The figure is less than half as high as the picture, or goes on beyond the left or right edge. */
type Flaw = 'small' | 'cropped';
/** Why the picture can not be used. Its background is not transparent, it is over the limits of a portrait, or nobody is in it. */
type Defect = 'opaque' | 'large' | 'empty';

/** Where the person is, and the face as long as the player has not moved it. */
interface MeasuredPortrait { figure: Area; face: Area; flaw: Flaw | null }

/** Each reason has its words under create.portrait. */
export type DrawnPortrait = { picture: Blob } & MeasuredPortrait | { failed: PictureError['reason'] | Defect };

/** Follows every description, so that each portrait stands free and whole. */
const RULES = 'Draw exactly one person, who is an adult of at least 18 years. Show the full body from head to feet, standing upright and facing the viewer, '
  + 'in a tall picture with some empty space on every side. The background is fully transparent: no scenery, no floor, no shadow on the ground, no frame and no text.';

/** Draws one portrait, once, since each costs the player. The words for a flaw or a failure are for the player, who decides whether to draw again. Throws only the reason of the signal. */
export async function drawPortrait({ connection, description, signal }: { connection: PictureConnection; description: string; signal?: AbortSignal }): Promise<DrawnPortrait> {
  try {
    const picture = await drawPicture({ connection, prompt: `${description.trim()}\n\n${RULES}`, signal });
    // Something that is no picture is a mistake of the service.
    const measured = await measurePortrait(picture).catch(() => { throw new PictureError('service'); });
    return 'figure' in measured ? { picture, ...measured } : measured;
  } catch (error) {
    if (error instanceof PictureError) return { failed: error.reason };
    throw error;
  }
}

/** An edge is never quite clear after the compression. */
const CLEAR = 16;

/** Looks at a new portrait. It stays as the service made it, because an iPhone can not write a webp, and pages leave out what is around the figure. */
export async function measurePortrait(picture: Blob): Promise<MeasuredPortrait | { failed: Defect }> {
  // A photo of a phone may be too much to decode.
  if (picture.size > MAX_PORTRAIT_BYTES) return { failed: 'large' };
  const image = await createImageBitmap(picture);
  const { width, height } = image;
  if (width > MAX_PORTRAIT_WIDTH || height > MAX_PORTRAIT_HEIGHT) return { failed: 'large' };
  const canvas = document.createElement('canvas');
  Object.assign(canvas, { width, height });
  const context = canvas.getContext('2d', { willReadFrequently: true })!;
  context.drawImage(image, 0, 0);
  const { data } = context.getImageData(0, 0, width, height);
  const filled = (x: number, y: number) => data[(y * width + x) * 4 + 3]! > CLEAR;
  if (filled(0, 0) || filled(width - 1, 0) || filled(0, height - 1) || filled(width - 1, height - 1)) return { failed: 'opaque' };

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
  if (!right) return { failed: 'empty' };
  const figure = { x: left / width, y: top / height, width: (right - left) / width, height: (bottom - top) / height };
  return {
    figure,
    face: faceIn(image, portraitPart(image, 'head', figure, null)),
    flaw: left === 0 || right === width ? 'cropped' : bottom - top < height / 2 ? 'small' : null,
  };
}
