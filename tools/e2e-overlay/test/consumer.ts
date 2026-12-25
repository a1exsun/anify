// Builds the consumer page with Vite the way a real host does: a package of its own that depends on this one.
import {cpSync, mkdirSync, mkdtempSync, rmSync, symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {build, defaultClientConditions} from 'vite';
import type {InlineConfig} from 'vite';

export const root = fileURLToPath(new URL('..', import.meta.url));
export const E2E: InlineConfig = {resolve: {conditions: ['anify-e2e', ...defaultClientConditions]}};

/** edit(folder) may change the copied source first. Returns the output folder and a clean-up. */
export async function buildConsumer(config: InlineConfig, edit: (folder: string) => void = () => {}) {
  const folder = mkdtempSync(join(tmpdir(), 'e2e-overlay-consumer-')), outDir = join(folder, 'dist');
  cpSync(join(root, 'test/consumer'), folder, {recursive: true});
  mkdirSync(join(folder, 'node_modules/@anify-open'), {recursive: true});
  symlinkSync(root, join(folder, 'node_modules/@anify-open/e2e-overlay'));
  edit(folder);
  await build({root: folder, base: './', configFile: false, logLevel: 'error', ...config, build: {outDir}});
  return {outDir, remove: () => rmSync(folder, {recursive: true})};
}
