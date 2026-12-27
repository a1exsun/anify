import { randomBytes } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export type LocalContext = {
  /** The folder of the repository. */
  root: string;
  /** The folder of this set of data. Everything that is written while playing belongs in it. */
  state: string;
  /** Uploaded games need another site than every page, so `games` is on 127.0.0.1 and the others are on localhost. */
  origins: { web: string; studio: string; api: string; ue: string; games: string };
  projectId: 'demo-anify';
  /** The world a new player starts in. */
  homeWorldId: string;
  /** Starts without a world and without rooms, as the framework is on its own. */
  empty?: boolean;
  /** Random, made once for each set of data. */
  secrets: { media: string; games: string; session: string };
  /** The account that exists from the start, with a verified address. */
  account: { uid: string; email: string; password: string };
};

const root = fileURLToPath(new URL('../../', import.meta.url));

/** The five ports follow each other, and the first one names the set of data. */
export function createContext(port: number, state = join(root, '.local', String(port))): LocalContext {
  mkdirSync(state, { recursive: true });
  const file = join(state, 'secrets.json');
  const secret = () => randomBytes(32).toString('hex');
  if (!existsSync(file)) writeFileSync(file, JSON.stringify({ media: secret(), games: secret(), session: secret() }), { mode: 0o600 });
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
    homeWorldId: 'lantern-bay',
    secrets: JSON.parse(readFileSync(file, 'utf8')) as LocalContext['secrets'],
    account: { uid: 'local-player', email: 'player@anify.test', password: 'anify-local' },
  };
}
