#!/usr/bin/env node
import fs from 'node:fs';

// Spark registers its shaders in the three it imports. If the page renders with another copy, every splat scene is black.
const dir = 'dist/assets';
const copies = fs
  .readdirSync(dir)
  .filter((file) => file.endsWith('.js'))
  .flatMap((file) =>
    [...fs.readFileSync(`${dir}/${file}`, 'utf8').matchAll(/__THREE__\s*=\s*[`'"](\d+)/g)].map((match) => `r${match[1]} in ${file}`),
  );

if (copies.length !== 1) {
  console.error(`Expected one copy of three in ${dir}, found ${copies.length}: ${copies.join(', ')}`);
  process.exit(1);
}
console.log(`One copy of three: ${copies[0]}`);
