import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';
import { promptHash, validatePromptDocuments } from '../worker/prompt-contract.ts';

// One-time seed artifact, never a runtime fallback or an overwrite of Studio edits.
const documents = validatePromptDocuments(JSON.parse(readFileSync(new URL('../prompts/initial-documents.json', import.meta.url), 'utf8')), true);
const hash = await promptHash(documents);
const temporary = mkdtempSync(join(tmpdir(), 'anify-prompt-seed-'));
try {
  const path = join(temporary, 'release.json');
  writeFileSync(path, JSON.stringify(documents));
  const result = spawnSync('wrangler', ['kv', 'key', 'put', `prompts:release:${hash}`, '--binding', 'WORLD_DATA', '--path', path, '--env', 'preview', '--remote'], { stdio: 'inherit' });
  if (result.status !== 0) throw new Error('Unable to seed published prompts.');
} finally { rmSync(temporary, { recursive: true, force: true }); }
