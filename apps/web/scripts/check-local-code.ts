// Fails when a build holds anything that only the local start of the repository may have. Run it after a build in which
// VITE_AUTH_EMULATOR was set, so that a forgotten condition shows.
import { readdirSync, readFileSync } from 'node:fs';

const LOCAL_ONLY = ['/__local', '__anify', 'dev-panel', 'anify.scene.frames', ...process.env.VITE_AUTH_EMULATOR ? [process.env.VITE_AUTH_EMULATOR] : []];
// Not the source maps, which hold the public code of the development tools too.
const files = readdirSync('dist', { recursive: true, encoding: 'utf8' }).filter((file) => /(\.(js|css|html|webmanifest)|_headers)$/u.test(file));
const found = files.flatMap((file) => {
  const text = readFileSync(`dist/${file}`, 'utf8');
  return LOCAL_ONLY.filter((mark) => text.includes(mark)).map((mark) => `${file}: ${mark}`);
});
if (files.length === 0) found.push('dist is empty');
if (found.length > 0) {
  console.error(`Local code in the build:\n${found.join('\n')}`);
  process.exit(1);
}
console.log(`No local code in ${files.length} built files.`);
