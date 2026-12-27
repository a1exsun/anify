import { randomBytes } from 'node:crypto';
import { existsSync, globSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type LocalContext = {
  /** The folder of the repository. */
  root: string;
  /** The folder of this set of data. Everything that is written while playing belongs in it. */
  state: string;
  /** Games need another site than every page, so `games` is on 127.0.0.1 and the others are on localhost. */
  origins: { web: string; studio: string; api: string; ue: string; games: string };
  projectId: 'demo-anify';
  /** The world a new player starts in. */
  homeWorldId: string;
  /** Starts without a world and without rooms, as the framework is on its own. So does a checkout whose worlds/ holds none. */
  empty?: boolean;
  /** Random, made once for each set of data. */
  secrets: { media: string; session: string };
  /** The account that exists from the start, with a verified address. */
  account: { uid: string; email: string; password: string };
};

const root = fileURLToPath(new URL('../../', import.meta.url));

/** The home world from the settings of Engine, or the first one of this checkout where that one is not in it. */
export function homeWorld() {
  const setting = /"HOME_WORLD_ID": "([^"]+)"/.exec(readFileSync(join(root, 'apps/engine/wrangler.jsonc'), 'utf8'))![1]!;
  const worlds = globSync('*/world.json', { cwd: join(root, 'worlds') }).map(dirname).sort();
  return { homeWorldId: worlds.includes(setting) ? setting : worlds[0] ?? setting, empty: worlds.length === 0 };
}

/** The five ports follow each other, and the first one names the set of data. */
export function createContext(port: number, state = join(root, '.local', String(port))): LocalContext {
  mkdirSync(state, { recursive: true });
  const file = join(state, 'secrets.json');
  const secret = () => randomBytes(32).toString('hex');
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ media: secret(), session: secret() }), { mode: 0o600 });
  return {
    root, state,
    origins: {
      web: `http://localhost:${port}`,
      studio: `http://localhost:${port + 1}`,
      api: `http://localhost:${port + 2}`,
      ue: `http://localhost:${port + 3}`,
      games: `http://127.0.0.1:${port + 4}`,
    },
    projectId: 'demo-anify',
    ...homeWorld(),
    secrets: JSON.parse(readFileSync(file, 'utf8')) as LocalContext['secrets'],
    account: { uid: 'local-player', email: 'player@anify.test', password: 'anify-local' },
  };
}
