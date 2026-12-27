// The repository of the modules and its GitHub, inside this process. It holds the rooms that players get, so a merge adds one
// and a revert takes it down, as on the real one. Pull requests last until the next start; what was merged stays.
import { startGitHub } from '../../apps/studio/tests/fixtures/github.ts';
import { roomKey } from '../../packages/module-contract/src/publish-room.ts';
import type { PublishedRoom } from '../../packages/module-contract/src/room.ts';

const repo = 'anify/modules';
const secret = 'local';

export async function startModules() {
  const github = await startGitHub({ repo, secret });
  return {
    origin: github.origin,
    bindings: { GITHUB_API: github.origin, MODULES_REPO: repo, GITHUB_APP_ID: github.app.id, GITHUB_APP_KEY: github.app.key, GITHUB_WEBHOOK_SECRET: secret },
    /** Call it when the rooms of this checkout are published. Studio deletes a published room that is not in here. */
    async fill(runtime: any) {
      const [entries, files] = [await runtime.getKVNamespace('WORLD_DATA', 'studio'), await runtime.getR2Bucket('PUBLIC_FILES', 'studio')];
      const bytes = async (address: string) => new Uint8Array(await (await files.get(address.slice('/r2/'.length))).arrayBuffer());
      const changes: Record<string, Uint8Array> = {};
      for (const { name } of (await entries.list({ prefix: roomKey('') })).keys) {
        const { model, preview, ...room } = await entries.get(name, 'json') as PublishedRoom;
        changes[`rooms/${room.id}/room.json`] = Buffer.from(`${JSON.stringify(room, null, 2)}\n`);
        changes[`rooms/${room.id}/room.glb`] = await bytes(model);
        changes[`rooms/${room.id}/preview.jpg`] = await bytes(preview);
      }
      github.connect(new URL('/github', await runtime.unsafeGetDirectURL('studio')).href);
      await github.push(changes);
    },
    /** What a maintainer does on GitHub. False when there is nothing to do it to. */
    async change(action: string, name: string): Promise<boolean> {
      if (action === 'merge' ? github.pulls[Number(name) - 1]?.state !== 'open' : !github.read('main').has(`rooms/${name}/room.json`)) return false;
      await (action === 'merge' ? github.merge(Number(name)) : github.revert(name));
      return true;
    },
    close: github.close,
  };
}
export type Modules = Awaited<ReturnType<typeof startModules>>;
