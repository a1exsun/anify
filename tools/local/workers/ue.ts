import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { build } from '../../../apps/engine/tests/helpers/local-engine.ts';
import { manifest } from '../../../apps/ue/host/release.ts';
import type { LocalContext } from '../context.ts';

type UeContext = Pick<LocalContext, 'root' | 'origins' | 'secrets'>;

/** The real scene Worker, with the web package that was built in this checkout or, without one, a stand-in page. */
export async function ueWorker({ root, origins, secrets }: UeContext, packaged = join(root, 'apps/ue/Saved/WebExport/Wasm')) {
  const scene = join(root, 'tools/local/scene');
  const folder = existsSync(join(packaged, 'index.html')) ? packaged : scene;
  // Browsers keep files under the version, so it has to follow this folder and not the published release.
  const { version } = await manifest(folder);
  const { outputFiles } = await build({
    entryPoints: [join(root, 'apps/ue/host/local.ts')], bundle: true, write: false, format: 'esm', target: 'es2022', logLevel: 'error',
    plugins: [{
      name: 'local-release',
      setup: (bundler: any) => bundler.onLoad({ filter: /[\\/]host[\\/]release\.json$/ }, () => ({ contents: JSON.stringify({ version }), loader: 'json' })),
    }],
  });
  return {
    name: 'ue',
    modules: true,
    script: outputFiles[0].text as string,
    compatibilityDate: '2026-07-16',
    bindings: { WEB_ORIGIN: origins.web, SESSION_KEY: secrets.session, FRAMES: readFileSync(join(scene, 'frames.js'), 'utf8') },
    serviceBindings: { ENGINE: 'engine', FOLDER: { disk: { path: folder } } },
  };
}
