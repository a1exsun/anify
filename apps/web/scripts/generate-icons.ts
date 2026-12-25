// Draws every size of the app icons in public/icons from the portrait and lettering in scripts/icons.
import path from 'node:path';
import sharp from 'sharp';

const iconsDir = path.resolve(import.meta.dirname, '../public/icons');
const rawDir = path.join(import.meta.dirname, 'icons');
const portraitPath = path.join(rawDir, 'portrait.webp');
const textPath = path.join(rawDir, 'text.webp');

/** Every size is scaled down from one drawing of this size. */
const BASE_SIZE = 1024;

const BAR_HEIGHT_RATIO = 180 / 1254;
const BAR_OPACITY = 0.55;
const TEXT_HEIGHT_RATIO = 0.55;
const TEXT_BLACK_THRESHOLD = 24;
const TEXT_PADDING = 6;

type Target = { file: string; size: number };

const targets: Target[] = [
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'favicon-16x16.png', size: 16 },
  { file: 'favicon-32x32.png', size: 32 },
  { file: 'icon-192x192.png', size: 192 },
  { file: 'icon-512x512.webp', size: 512 },
];

async function makeTransparentText() {
  const { data, info } = await sharp(textPath)
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  const output = Buffer.alloc(info.width * info.height * 4);
  let minX = info.width;
  let minY = info.height;
  let maxX = -1;
  let maxY = -1;

  for (
    let pixelIndex = 0, sourceIndex = 0, outputIndex = 0;
    sourceIndex < data.length;
    pixelIndex += 1, sourceIndex += 3, outputIndex += 4
  ) {
    const brightness = Math.max(data[sourceIndex], data[sourceIndex + 1], data[sourceIndex + 2]);
    const alpha = brightness <= TEXT_BLACK_THRESHOLD
      ? 0
      : Math.round(((brightness - TEXT_BLACK_THRESHOLD) / (255 - TEXT_BLACK_THRESHOLD)) * 255);

    output[outputIndex] = 255;
    output[outputIndex + 1] = 255;
    output[outputIndex + 2] = 255;
    output[outputIndex + 3] = alpha;

    if (alpha > 0) {
      const x = pixelIndex % info.width;
      const y = Math.floor(pixelIndex / info.width);
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }

  if (maxX === -1 || maxY === -1) {
    throw new Error(`No visible text found in ${textPath}`);
  }

  return sharp(output, {
    raw: {
      width: info.width,
      height: info.height,
      channels: 4,
    },
  })
    .extract({
      left: minX,
      top: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    })
    .extend({
      top: TEXT_PADDING,
      bottom: TEXT_PADDING,
      left: TEXT_PADDING,
      right: TEXT_PADDING,
      background: { r: 255, g: 255, b: 255, alpha: 0 },
    })
    .png()
    .toBuffer();
}

async function composeIcon(iconSize: number) {
  const barHeight = Math.round(iconSize * BAR_HEIGHT_RATIO);
  const portraitBuffer = await sharp(portraitPath)
    .resize(iconSize, iconSize, {
      fit: 'cover',
      position: 'center',
      // Without this, WebP is already scaled while it is decoded, which changes the drawing.
      fastShrinkOnLoad: false,
    })
    .png()
    .toBuffer();

  const textBuffer = await makeTransparentText();
  const textHeight = Math.round(barHeight * TEXT_HEIGHT_RATIO);
  const resizedText = await sharp(textBuffer)
    .resize({ height: textHeight })
    .png()
    .toBuffer();
  const textMetadata = await sharp(resizedText).metadata();

  if (!textMetadata.width || !textMetadata.height) {
    throw new Error('Could not read resized text dimensions');
  }

  const barBuffer = await sharp({
    create: {
      width: iconSize,
      height: barHeight,
      channels: 4,
      background: { r: 0, g: 0, b: 0, alpha: BAR_OPACITY },
    },
  }).png().toBuffer();

  return sharp(portraitBuffer)
    .composite([
      {
        input: barBuffer,
        left: 0,
        top: iconSize - barHeight,
      },
      {
        input: resizedText,
        left: Math.round((iconSize - textMetadata.width) / 2),
        top: Math.round(iconSize - barHeight + (barHeight - textMetadata.height) / 2),
      },
    ])
    .png()
    .toBuffer();
}

const baseIcon = await composeIcon(BASE_SIZE);
for (const target of targets) {
  await sharp(baseIcon)
    .resize(target.size, target.size, {
      fit: 'cover',
      position: 'center',
    })
    .removeAlpha()
    // `force: false` leaves the choice of format to the file name.
    .png({ compressionLevel: 9, adaptiveFiltering: true, force: false })
    .webp({ quality: 95, effort: 6, smartSubsample: true, force: false })
    .toFile(path.join(iconsDir, target.file));
}

console.log(`Wrote ${path.relative(process.cwd(), iconsDir)}`);
