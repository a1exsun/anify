import type { Area } from '@anify/module-contract/character';

interface Size { width: number; height: number }

/** How much wider the picture of a head is than its face, for the hair and the chin. */
const HEAD = 1.6;

/** The part of a portrait to show, in its own pixels: the figure without the empty space around, or a square around the head. */
export function portraitPart(picture: Size, show: 'figure' | 'head', figure: Area | null, face: Area | null): Area {
  const inPixels = ({ x, y, width, height }: Area) => ({ x: x * picture.width, y: y * picture.height, width: width * picture.width, height: height * picture.height });
  const body = inPixels(figure ?? { x: 0, y: 0, width: 1, height: 1 });
  if (show === 'figure') return body;
  if (face) {
    const { x, y, width, height } = inPixels(face);
    const side = Math.max(width, height) * HEAD;
    return { x: x + (width - side) / 2, y: y + (height - side) / 2, width: side, height: side };
  }
  // The head of a standing person fits into the upper quarter, also with much hair.
  const side = body.height / 4;
  return { x: body.x + (body.width - side) / 2, y: body.y, width: side, height: side };
}

/** The face for which portraitPart shows this square around the head, or the nearest one inside the picture. */
export function faceIn(picture: Size, { x, y, width: side }: Area): Area {
  const face = Math.min(side / HEAD, picture.width, picture.height);
  const start = (at: number, whole: number) => Math.min(Math.max(at + (side - face) / 2, 0), whole - face);
  return { x: start(x, picture.width) / picture.width, y: start(y, picture.height) / picture.height, width: face / picture.width, height: face / picture.height };
}
