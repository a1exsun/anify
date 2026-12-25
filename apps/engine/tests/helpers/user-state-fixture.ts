import { registerHooks } from 'node:module';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import type { UserStateNamespace } from '../../worker/operation-store.ts';

// Only the platform base class is stubbed; run the real DO SQL and transactions.
const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'cloudflare:workers') return {
      url: 'data:text/javascript,export class DurableObject { constructor(ctx) { this.ctx = ctx; } }'
        + 'export class RpcTarget {} export class WorkerEntrypoint { constructor(ctx, env) { this.env = env; } }', shortCircuit: true,
    };
    return nextResolve(specifier, context);
  },
});
const { UserStateDO } = await import('../../worker/user-state-do.ts');
export const { UserStateBinding } = await import('../../worker/user-state-binding.ts');
export const { AdventureMediaBinding } = await import('../../worker/adventure-media-binding.ts');
hooks.deregister();

/** The real UserStateDO on an in-memory SQLite database; pass an existing database to model an eviction and reload. */
export function userStateObject(db = new DatabaseSync(':memory:'), onQuery: (query: string) => void = () => {}) {
  const storage = {
    sql: { exec(query: string, ...bindings: SQLInputValue[]) {
      if (query.includes('CREATE TABLE')) { db.exec(query); return; }
      onQuery(query);
      const statement = db.prepare(query);
      const rows = statement.columns().length ? statement.all(...bindings) : (statement.run(...bindings), []);
      return { toArray: () => rows, one: () => {
        if (rows.length !== 1) throw new Error(`Expected exactly one row, received ${rows.length}.`);
        return rows[0];
      } };
    } },
    transactionSync<T>(callback: () => T): T {
      db.exec('BEGIN');
      try { const result = callback(); db.exec('COMMIT'); return result; }
      catch (error) { db.exec('ROLLBACK'); throw error; }
    },
  };
  return { db, object: new UserStateDO({ storage } as unknown as DurableObjectState, {} as Cloudflare.Env) };
}

const RPC_METHODS = ['getSnapshotJson', 'getReceiptJson', 'getCharacterMemories', 'clearUserData', 'commitStageJson',
  'isBoundElsewhere', 'getCompanionsJson', 'getSlotJson', 'getMediaBookmarksJson'] as const;

/** One isolated UserStateDO per uid, reached through asynchronous calls as over RPC. */
export function userStateNamespace() {
  const users = new Map<string, { db: DatabaseSync; stub: Record<string, (...args: never[]) => Promise<unknown>> }>();
  const open = (db?: DatabaseSync) => {
    const state = userStateObject(db);
    const call = state.object as unknown as Record<string, (...args: unknown[]) => unknown>;
    return { db: state.db, stub: Object.fromEntries(RPC_METHODS.map((name) => [name, async (...args: unknown[]) => call[name](...args)])) };
  };
  return {
    getByName(uid: string) {
      if (!users.has(uid)) users.set(uid, open());
      return users.get(uid)!.stub;
    },
    /** Drop every object instance and reopen it on its stored data. */
    reload() {
      for (const [uid, { db }] of users) users.set(uid, open(db));
    },
  } as unknown as UserStateNamespace & { reload(): void };
}
