// Draws every size of the app icons in public/icons from the portraits and lettering in scripts/icons.
import fs from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';

const iconsDir = path.resolve(import.meta.dirname, '../public/icons');
const rawDir = path.join(import.meta.dirname, 'icons');

const BAR_HEIGHT_RATIO = 180 / 1254;
const BAR_OPACITY = 0.55;
const TEXT_HEIGHT_RATIO = 0.55;
const TEXT_BLACK_THRESHOLD = 24;
const TEXT_PADDING = 6;

type Target = { file: string; size: number };
type Input = { name: string; portraitPath: string; textPath: string; outputDir: string };

const targets: Target[] = [
  { file: 'apple-touch-icon.png', size: 180 },
  { file: 'favicon-16x16.png', size: 16 },
  { file: 'favicon-32x32.png', size: 32 },
  { file: 'icon-192x192.png', size: 192 },
  { file: 'icon-512x512.png', size: 512 },
  { file: 'icon-maskable-512x512.png', size: 512 },
];
const optionalTargets: Target[] = [
  { file: 'icon-1024x1024.png', size: 1024 },
];

async function pathExists(filePath: string) {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function collectIconInputs() {
  const entries = await fs.readdir(rawDir, { withFileTypes: true });
  const inputs: Input[] = [];

  for (const entry of entries) {
    if (!entry.isDirectory()) continue;

    const inputDir = path.join(rawDir, entry.name);
    const portraitPath = path.join(inputDir, 'portrait.png');
    const textPath = path.join(inputDir, 'text.png');

    if (!await pathExists(portraitPath) || !await pathExists(textPath)) {
      throw new Error(`Expected ${path.relative(process.cwd(), inputDir)} to contain portrait.png and text.png`);
    }

    inputs.push({
      name: entry.name,
      portraitPath,
      textPath,
      outputDir: entry.name === 'main' ? iconsDir : path.join(iconsDir, entry.name),
    });
  }

  return inputs.sort((left, right) => left.name.localeCompare(right.name));
}

async function makeTransparentText(textPath: string) {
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

function canGenerateTarget(metadata: sharp.Metadata, target: Target) {
  return metadata.width >= target.size
    && metadata.height >= target.size;
}

async function composeIcon(input: Input, iconSize: number) {
  const barHeight = Math.round(iconSize * BAR_HEIGHT_RATIO);
  const portraitBuffer = await sharp(input.portraitPath)
    .resize(iconSize, iconSize, {
      fit: 'cover',
      position: 'center',
    })
    .png()
    .toBuffer();

  const textBuffer = await makeTransparentText(input.textPath);
  const textHeight = Math.round(barHeight * TEXT_HEIGHT_RATIO);
  const resizedText = await sharp(textBuffer)
    .resize({ height: textHeight })
    .png()
    .toBuffer();
  const textMetadata = await sharp(resizedText).metadata();

  if (!textMetadata.width || !textMetadata.height) {
    throw new Error(`Could not read resized text dimensions for ${input.name}`);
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

async function writeIconSet(input: Input) {
  await fs.mkdir(input.outputDir, { recursive: true });

  const portraitMetadata = await sharp(input.portraitPath).metadata();
  const outputTargets = [
    ...targets,
    ...optionalTargets.filter((target) => canGenerateTarget(portraitMetadata, target)),
  ];
  const maxTargetSize = Math.max(...outputTargets.map((target) => target.size));
  const baseIcon = await composeIcon(input, maxTargetSize);

  for (const target of outputTargets) {
    const outputPath = path.join(input.outputDir, target.file);
    await sharp(baseIcon)
      .resize(target.size, target.size, {
        fit: 'cover',
        position: 'center',
      })
      .png()
      .toFile(outputPath);
  }

  console.log(`Wrote ${path.relative(process.cwd(), input.outputDir)}`);
}

const inputs = await collectIconInputs();
if (inputs.length === 0) {
  throw new Error(`No icon input folders found in ${rawDir}`);
}

for (const input of inputs) {
  await writeIconSet(input);
}
