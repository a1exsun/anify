import assert from 'node:assert/strict';
import test from 'node:test';
import { promptDocuments } from '../helpers/prompt-fixture.ts';
import { validatePromptDocuments, renderPrompt } from '../../worker/prompt-contract.ts';

test('published prompt contracts enforce slots, identities, references, paths and variables', () => {
  for (const mutation of [
    (docs: typeof promptDocuments) => { docs.push(docs[0]); },
    (docs: typeof promptDocuments) => { docs[0].filePath = 'skills/../../secret.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.filePath = 'skills/changed/SKILL.md'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content += '\n[Missing](references/missing.md)'; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'host.turn')!.variables = []; },
    (docs: typeof promptDocuments) => { docs.find(d => d.id === 'gm-adventure')!.content = '---\nname: wrong\ndescription: Wrong\n---\nRules'; },
  ]) {
    const documents = structuredClone(promptDocuments); mutation(documents);
    assert.throws(() => validatePromptDocuments(documents, true));
  }
  const documents = structuredClone(promptDocuments);
  documents.push({ id: 'gm.new-reference', title: 'New reference', category: 'gm', content: 'New rules', filePath: 'skills/anify-gm-adventure/references/new.md', variables: [] });
  documents.find(d => d.id === 'gm-adventure')!.content += '\n[New reference](references/new.md)';
  assert.equal(validatePromptDocuments(documents, true).length, documents.length);
  assert.throws(() => renderPrompt(documents, 'host.turn', { plugins: 'gm' }));
});
