import type { Area } from '@anify/module-contract/character';

/** The part of a portrait to show, in its own pixels: the figure without the empty space around, or a square around the head. */
export function portraitPart(picture: { width: number; height: number }, show: 'figure' | 'head', figure: Area | null, face: Area | null): Area {
  const inPixels = ({ x, y, width, height }: Area) => ({ x: x * picture.width, y: y * picture.height, width: width * picture.width, height: height * picture.height });
  const body = inPixels(figure ?? { x: 0, y: 0, width: 1, height: 1 });
  if (show === 'figure') return body;
  if (face) {
    const { x, y, width, height } = inPixels(face);
    // Leaves room for the hair and the chin.
    const side = Math.max(width, height) * 1.6;
    return { x: x + (width - side) / 2, y: y + (height - side) / 2, width: side, height: side };
  }
  // The head of a standing person fits into the upper quarter, also with much hair.
  const side = body.height / 4;
  return { x: body.x + (body.width - side) / 2, y: body.y, width: side, height: side };
}
