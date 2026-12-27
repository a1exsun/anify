// The repository on GitHub, inside this process. Its branch dev holds the rooms, worlds and characters that players get, so a merge adds one
// and a revert takes it down, as on the real one. Pull requests last until the next start; what was merged stays.
import { startGitHub } from '../../apps/studio/tests/fixtures/github.ts';
import { KINDS, moduleFolder, written } from '../../packages/module-contract/src/modules.ts';
import { roomKey } from '../../packages/module-contract/src/publish-room.ts';
import { worldKey } from '../../packages/module-contract/src/publish-world.ts';
import { characterKey } from '../../packages/module-contract/src/publish-character.ts';
import type { PublishedCharacter } from '../../packages/module-contract/src/character.ts';
import { isDraftWorld, TRIAL } from '../../packages/module-contract/src/trial.ts';
import type { PublishedRoom } from '../../packages/module-contract/src/room.ts';

const repo = 'local/anify';
const secret = 'local';

export async function startModules() {
  const github = await startGitHub({ repo, secret });
  // Data from before may hold a look at dev that is already due. On the empty branch it would take every room and world down while `fill` reads them.
  const filled = Promise.withResolvers<void>();
  github.hooks.before = () => filled.promise;
  return {
    origin: github.origin,
    bindings: { GITHUB_API: github.origin, MODULES_REPO: repo, GITHUB_APP_ID: github.app.id, GITHUB_APP_KEY: github.app.key, GITHUB_WEBHOOK_SECRET: secret },
    /** Call it when the modules of this checkout are published. Studio deletes a published one that is not in here. */
    async fill(runtime: any) {
      const [entries, files] = [await runtime.getKVNamespace('WORLD_DATA', 'studio'), await runtime.getR2Bucket('PUBLIC_FILES', 'studio')];
      const bytes = async (address: string) => new Uint8Array(await (await files.get(address.slice('/r2/'.length))).arrayBuffer());
      const changes: Record<string, Uint8Array> = {};
      for (const { name } of (await entries.list({ prefix: roomKey('') })).keys) {
        const { model, preview, ...room } = await entries.get(name, 'json') as PublishedRoom;
        changes[`rooms/${room.id}/room.json`] = written(room);
        changes[`rooms/${room.id}/room.glb`] = await bytes(model);
        changes[`rooms/${room.id}/preview.jpg`] = await bytes(preview);
      }
      for (const { name } of (await entries.list({ prefix: 'worlds:' })).keys) {
        const { schemaVersion, worldId, author, locales } = await entries.get(name, 'json');
        if (name !== worldKey(worldId) || isDraftWorld(worldId)) continue;
        // A published picture is only known by its content, whose first letters become its name.
        const pictures = new Map<string, string>();
        const text = JSON.stringify({ schemaVersion, worldId, author, locales }).replace(/\/r2\/modules\/worlds\/([0-9a-f]{40})[0-9a-f]{24}(\.(?:jpg|webp))/g, (address, start, ending) => {
          pictures.set(`pictures/${start}${ending}`, address);
          return `pictures/${start}${ending}`;
        });
        changes[`worlds/${worldId}/world.json`] = written(JSON.parse(text));
        for (const [path, address] of pictures) changes[`worlds/${worldId}/${path}`] = await bytes(address);
      }
      for (const { name } of (await entries.list({ prefix: characterKey('') })).keys) {
        if (name.startsWith(characterKey(TRIAL))) continue;
        const { portrait, ...character } = await entries.get(name, 'json') as PublishedCharacter;
        changes[`characters/${character.id}/character.json`] = written(character);
        changes[`characters/${character.id}/portrait.webp`] = await bytes(portrait!);
      }
      github.connect(new URL('/github', await runtime.unsafeGetDirectURL('studio')).href);
      await github.push(changes);
      filled.resolve();
    },
    /** What a maintainer does on GitHub, with the number of a pull request or the ID of a module. False when there is nothing to do it to. */
    async change(action: string, name: string): Promise<boolean> {
      if (action === 'merge') {
        if (github.pulls[Number(name) - 1]?.state !== 'open') return false;
        await github.merge(Number(name));
        return true;
      }
      const kind = KINDS.find((one) => github.read('dev').has(`${moduleFolder(one, name)}/${one}.json`));
      if (kind) await github.revert(name, `${kind}s`);
      return kind !== undefined;
    },
    close: github.close,
  };
}
export type Modules = Awaited<ReturnType<typeof startModules>>;
