import { PROVIDERS, type Endpoint, type ProviderId } from './providers.ts';

interface Chosen {
  key: string;
  /** Empty after a sign-in with OpenRouter, until the player chooses one. */
  model: string;
  /** Whether the model can look at pictures. Missing when nobody knows. */
  vision?: boolean;
}

/** Who answers while the player creates. */
export type Connection =
  | { kind: 'key'; provider: ProviderId } & Chosen
  | { kind: 'custom' } & Endpoint & Chosen
  /** The plan of the player, only in the local start, which keeps the sign-in and has an address of its own for it. */
  | { kind: 'chatgpt' } & Endpoint & Chosen;

/** Who draws, with a key that is already here. */
export interface Drawing {
  using: 'openai' | 'openrouter' | 'custom';
  model: string;
}

export interface Connections {
  /** Missing until the player has set one up. Anify offers none of its own. */
  using?: 'custom' | 'chatgpt' | ProviderId;
  keys: Partial<Record<ProviderId, Chosen>>;
  custom?: Endpoint & Chosen;
  chatgpt?: Endpoint & Chosen;
  /** Missing until the player chooses. */
  drawing?: Drawing;
  /** Whether the connection also answers in the chats and the adventures. */
  playing?: boolean;
}

/** The only place that keeps the keys of the player. They stay in this browser and belong to one account. */
const STORAGE_KEY = 'anify-create-connection';

export function readConnections(uid: string): Connections {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Connections & { uid: string } | null;
  return stored?.uid === uid ? { using: stored.using, keys: stored.keys, custom: stored.custom, chatgpt: stored.chatgpt, drawing: stored.drawing, playing: stored.playing } : { keys: {} };
}

export function currentConnection({ using, keys, custom, chatgpt }: Connections): Connection | undefined {
  if (using === 'custom') return { kind: 'custom', ...custom! };
  if (using === 'chatgpt') return { kind: 'chatgpt', ...chatgpt! };
  return using && { kind: 'key', provider: using, ...keys[using]! };
}

export const nameOf = (connection: Connection) => connection.kind === 'key' ? PROVIDERS[connection.provider].name : connection.kind === 'chatgpt' ? 'ChatGPT' : new URL(connection.baseUrl).host;

function write(uid: string, connections: Connections): Connections {
  localStorage.setItem(STORAGE_KEY, JSON.stringify({ uid, ...connections }));
  return connections;
}

/** Keeps the connection, and uses it once it has a model. */
export function saveConnection(uid: string, connection: Connection): Connections {
  const stored = readConnections(uid);
  const { kind, ...chosen } = connection;
  if (kind !== 'key') return write(uid, { ...stored, using: kind, [kind]: chosen as Endpoint & Chosen });
  const { provider, key, model, vision } = connection;
  return write(uid, { ...stored, using: model ? provider : stored.using, keys: { ...stored.keys, [provider]: { key, model, vision } } });
}

export function saveDrawing(uid: string, drawing: Drawing): Connections {
  return write(uid, { ...readConnections(uid), drawing });
}

export function savePlaying(uid: string, playing: boolean): Connections {
  return write(uid, { ...readConnections(uid), playing });
}

/** Whether the player's own AI answers in the chats and the adventures. */
export function playsWithOwnModel(uid: string): boolean {
  const connections = readConnections(uid);
  return Boolean(connections.playing && connections.using);
}

export function removeConnection(uid: string, which: 'custom' | 'chatgpt' | ProviderId): Connections {
  const { using, keys, custom, chatgpt, drawing, playing } = readConnections(uid);
  const { [which as ProviderId]: _removed, ...rest } = keys;
  return write(uid, {
    using: using === which ? undefined : using, keys: rest, custom: which === 'custom' ? undefined : custom,
    chatgpt: which === 'chatgpt' ? undefined : chatgpt,
    drawing: drawing?.using === which ? undefined : drawing,
    // The next connection may cost something else, so the player decides again.
    playing: using === which ? undefined : playing,
  });
}

/** After a sign-out, or when somebody else signs in. */
export function forgetConnectionsOfOthers(uid: string | undefined): void {
  const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as { uid: string } | null;
  if (stored && stored.uid !== uid) localStorage.removeItem(STORAGE_KEY);
}

/** Only https, so that nobody on the way reads the key. The local start also serves http. */
export function isServiceUrl(text: string): boolean {
  if (!URL.canParse(text)) return false;
  const { protocol, hostname, username, search, hash } = new URL(text);
  if (username || search || hash) return false;
  return protocol === 'https:' || (Boolean(import.meta.env?.DEV) && protocol === 'http:' && ['localhost', '127.0.0.1'].includes(hostname));
}
