import { DurableObject } from 'cloudflare:workers';

import { isCanonicalSave, type CanonicalSaveRecord } from './canonical-save.ts';
import type { MediaKind } from './media-model.ts';
import type { PendingTurn } from './operation-store.ts';
import { isDraftWorld } from '../src/adapters/server/KvDataProvider.ts';
import type { PlayerCompanion } from '../src/types.ts';

/** One companion adventure save: a published world played with one of the player's own companions. */
export interface AdventureSlot {
  worldId: string;
  companionId: string;
}

export interface UserStateSnapshot {
  /** Account-wide concurrency version; every commit and slot switch increments it. */
  version: number;
  /** The companion adventure whose save is active, or null in the reality save. */
  active: AdventureSlot | null;
  /** Published world revision recorded when the active adventure was last entered. */
  worldRevision: number | null;
  save: CanonicalSaveRecord | null;
  pending: PendingTurn | null;
}

/** A finished media task the player keeps in one save; its title and link always come from the task itself. */
export interface MediaBookmark {
  taskId: string;
  sourceSessionId: string;
  kind: MediaKind;
}

interface UserStateReceipt {
  input_json: string;
  result_json: string;
}

interface UserStateMemoryUpdate {
  character: string;
  records_json: string;
}

export interface UserStateCommitInput {
  expected_version: number;
  operation_id: string;
  stage: string;
  input_json: string;
  result_json: string;
  save_json?: string | null;
  pending_json?: string | null;
  memory_updates: UserStateMemoryUpdate[];
  /** Operation, GM thread and session keys that belong to the active save. */
  bindings?: string[];
  switch_to?: { slot: AdventureSlot; world_revision: number; save_json?: string } | { slot: null };
  companion?: PlayerCompanion;
  media_bookmark?: MediaBookmark & { saved: boolean };
  /** Drop the active save's bookmarks because its progress is being replaced. */
  clear_media_bookmarks?: boolean;
}

type UserStateCommitResult =
  | { status: 'committed'; result_json: string }
  | { status: 'replayed'; result_json: string }
  | { status: 'conflict' }
  | { status: 'slot_changed' };

interface StateRow extends Record<string, SqlStorageValue> {
  save_json: string | null;
  pending_json: string | null;
  world_revision: number | null;
}

interface ReceiptRow extends Record<string, SqlStorageValue> {
  input_json: string;
  result_json: string;
}

const MAX_RECEIPTS = 5_000;
// Outlives receipts, so a retained receipt never loses the save it belongs to.
const MAX_BINDINGS = 20_000;
const REALITY = '';
const MAX_REMEMBERED_CHARACTERS = 100;

// JSON keeps the pair collision-free whatever characters a world ID contains.
function slotKey(slot: AdventureSlot | null): string {
  return slot ? JSON.stringify([slot.worldId, slot.companionId]) : REALITY;
}

function parseSlot(key: string): AdventureSlot | null {
  if (key === REALITY) return null;
  const [worldId, companionId] = JSON.parse(key) as [string, string];
  return { worldId, companionId };
}

export class UserStateDO extends DurableObject {
  constructor(ctx: DurableObjectState, env: Cloudflare.Env) {
    super(ctx, env);
    this.ctx.storage.sql.exec(`
      CREATE TABLE IF NOT EXISTS user_state (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        version INTEGER NOT NULL,
        save_json TEXT,
        pending_json TEXT
      );
      INSERT OR IGNORE INTO user_state (singleton, version, save_json, pending_json)
      VALUES (1, 0, NULL, NULL);
      CREATE TABLE IF NOT EXISTS operation_receipts (
        operation_id TEXT NOT NULL,
        stage TEXT NOT NULL,
        input_json TEXT NOT NULL,
        result_json TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (operation_id, stage)
      );
      CREATE TABLE IF NOT EXISTS character_memories (
        character TEXT PRIMARY KEY,
        records_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS companions (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        description TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS active_slot (
        singleton INTEGER PRIMARY KEY CHECK (singleton = 1),
        slot TEXT NOT NULL
      );
      INSERT OR IGNORE INTO active_slot (singleton, slot) VALUES (1, '');
      CREATE TABLE IF NOT EXISTS adventure_slots (
        slot TEXT PRIMARY KEY,
        world_revision INTEGER NOT NULL,
        save_json TEXT NOT NULL,
        pending_json TEXT
      );
      CREATE TABLE IF NOT EXISTS slot_memories (
        slot TEXT NOT NULL,
        character TEXT NOT NULL,
        records_json TEXT NOT NULL,
        PRIMARY KEY (slot, character)
      );
      CREATE TABLE IF NOT EXISTS slot_bindings (
        key TEXT PRIMARY KEY,
        slot TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS media_bookmarks (
        slot TEXT NOT NULL,
        task_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        PRIMARY KEY (slot, task_id)
      );
    `);
    const saves = this.ctx.storage.sql.exec<{ slot: string; save_json: string }>(
      `SELECT '${REALITY}' AS slot, save_json FROM user_state WHERE save_json IS NOT NULL
       UNION ALL SELECT slot, save_json FROM adventure_slots`,
    ).toArray();
    for (const { slot, save_json } of saves) if (!isCanonicalSave(JSON.parse(save_json))) this.dropSave(slot);
  }

  /** Removes a save that this Engine cannot read with everything that belongs to it, so the player starts that one anew. */
  private dropSave(slot: string): void {
    console.warn(JSON.stringify({ code: 'UNREADABLE_SAVE_DROPPED', save: slot === REALITY ? 'reality' : 'adventure' }));
    this.ctx.storage.transactionSync(() => {
      const { sql } = this.ctx.storage;
      sql.exec('UPDATE user_state SET version = version + 1');
      if (slot === REALITY) {
        sql.exec('UPDATE user_state SET save_json = NULL, pending_json = NULL');
        sql.exec('DELETE FROM character_memories');
      }
      sql.exec("DELETE FROM operation_receipts WHERE 'op:' || operation_id IN (SELECT key FROM slot_bindings WHERE slot = ?)", slot);
      for (const table of ['adventure_slots', 'slot_memories', 'slot_bindings', 'media_bookmarks']) {
        sql.exec(`DELETE FROM ${table} WHERE slot = ?`, slot);
      }
      sql.exec('UPDATE active_slot SET slot = ? WHERE slot = ?', REALITY, slot);
    });
  }

  private activeKey(): string {
    return this.ctx.storage.sql.exec<{ slot: string }>('SELECT slot FROM active_slot WHERE singleton = 1').one().slot;
  }

  // The reality save stays in user_state, so adventures never rewrite it.
  private stateRow(slot: string): StateRow | null {
    return (slot === REALITY
      ? this.ctx.storage.sql.exec<StateRow>('SELECT save_json, pending_json, NULL AS world_revision FROM user_state WHERE singleton = 1')
      : this.ctx.storage.sql.exec<StateRow>('SELECT save_json, pending_json, world_revision FROM adventure_slots WHERE slot = ?', slot)
    ).toArray()[0] ?? null;
  }

  /** Whether any operation, thread or session key belongs to a save other than the active one. */
  isBoundElsewhere(bindingsJson: string): boolean {
    const active = this.activeKey();
    return (JSON.parse(bindingsJson) as string[]).some((key) => {
      const bound = this.ctx.storage.sql.exec<{ slot: string }>('SELECT slot FROM slot_bindings WHERE key = ?', key).toArray()[0];
      return bound !== undefined && bound.slot !== active;
    });
  }

  private bind(key: string, slot: string): void {
    this.ctx.storage.sql.exec('INSERT OR REPLACE INTO slot_bindings (key, slot) VALUES (?, ?)', key, slot);
  }

  /** The player's companions together with the active adventure they were read under. */
  getCompanionsJson(): string {
    return JSON.stringify({
      companions: this.ctx.storage.sql.exec('SELECT id, name, description FROM companions ORDER BY rowid').toArray(),
      active: parseSlot(this.activeKey()),
    });
  }

  /** The active save's media bookmarks, newest first, together with the save they belong to. */
  getMediaBookmarksJson(): string {
    const active = this.activeKey();
    return JSON.stringify({
      active: parseSlot(active),
      bookmarks: this.ctx.storage.sql.exec(
        `SELECT task_id AS taskId, session_id AS sourceSessionId, kind, created_at AS createdAt
         FROM media_bookmarks WHERE slot = ? ORDER BY created_at DESC, rowid DESC`,
        active,
      ).toArray(),
    });
  }

  getSlotJson(slotJson: string): string | null {
    const row = this.stateRow(slotKey(JSON.parse(slotJson) as AdventureSlot));
    return row ? JSON.stringify({ worldRevision: row.world_revision, save: JSON.parse(row.save_json!) }) : null;
  }

  getSnapshotJson(): string {
    const { version } = this.ctx.storage.sql.exec<{ version: number }>('SELECT version FROM user_state WHERE singleton = 1').one();
    const active = this.activeKey();
    const row = this.stateRow(active)!;
    return JSON.stringify({
      version,
      active: parseSlot(active),
      worldRevision: row.world_revision,
      save: row.save_json === null ? null : JSON.parse(row.save_json) as CanonicalSaveRecord,
      pending: row.pending_json === null ? null : JSON.parse(row.pending_json) as PendingTurn,
    } satisfies UserStateSnapshot);
  }

  getReceiptJson(operationId: string, stage: string): string | null {
    const rows = this.ctx.storage.sql.exec<ReceiptRow>(
      'SELECT input_json, result_json FROM operation_receipts WHERE operation_id = ? AND stage = ?',
      operationId,
      stage,
    ).toArray();
    return rows[0] ? JSON.stringify(rows[0] satisfies UserStateReceipt) : null;
  }

  getCharacterMemories(character: string): string {
    const active = this.activeKey();
    const rows = (active === REALITY
      ? this.ctx.storage.sql.exec<{ records_json: string }>('SELECT records_json FROM character_memories WHERE character = ?', character)
      : this.ctx.storage.sql.exec<{ records_json: string }>('SELECT records_json FROM slot_memories WHERE slot = ? AND character = ?', active, character)
    ).toArray();
    return rows[0]?.records_json ?? '[]';
  }

  clearUserData(): void {
    this.ctx.storage.transactionSync(() => {
      this.ctx.storage.sql.exec(
        `UPDATE user_state
         SET version = version + 1, save_json = NULL, pending_json = NULL
         WHERE singleton = 1`,
      );
      this.ctx.storage.sql.exec('DELETE FROM character_memories');
      this.ctx.storage.sql.exec('DELETE FROM operation_receipts');
      for (const table of ['companions', 'adventure_slots', 'slot_memories', 'slot_bindings', 'media_bookmarks']) {
        this.ctx.storage.sql.exec(`DELETE FROM ${table}`);
      }
      this.ctx.storage.sql.exec("UPDATE active_slot SET slot = ''");
    });
  }

  commitStageJson(inputJson: string): string {
    const input = JSON.parse(inputJson) as UserStateCommitInput;
    const result = this.ctx.storage.transactionSync<UserStateCommitResult>(() => {
      const bindings = input.bindings ?? [];
      if (this.isBoundElsewhere(JSON.stringify(bindings))) return { status: 'slot_changed' };
      const receiptJson = this.getReceiptJson(input.operation_id, input.stage);
      const receipt = receiptJson === null ? null : JSON.parse(receiptJson) as UserStateReceipt;
      if (receipt) {
        if (receipt.input_json !== input.input_json) {
          throw new Error(`Operation stage ${input.stage} was already used with different arguments.`);
        }
        return { status: 'replayed', result_json: receipt.result_json };
      }

      const state = this.ctx.storage.sql.exec<{ version: number }>(
        'SELECT version FROM user_state WHERE singleton = 1',
      ).one();
      if (state.version !== input.expected_version) {
        return { status: 'conflict' };
      }

      const active = this.activeKey();
      const assignments: string[] = [];
      const values: Array<string | null> = [];
      if (input.save_json !== undefined) {
        assignments.push('save_json = ?');
        values.push(input.save_json);
      }
      if (input.pending_json !== undefined) {
        assignments.push('pending_json = ?');
        values.push(input.pending_json);
      }
      if (active === REALITY) {
        this.ctx.storage.sql.exec(
          `UPDATE user_state SET ${['version = version + 1', ...assignments].join(', ')} WHERE singleton = 1`,
          ...values,
        );
      } else {
        this.ctx.storage.sql.exec('UPDATE user_state SET version = version + 1 WHERE singleton = 1');
        if (assignments.length) {
          this.ctx.storage.sql.exec(`UPDATE adventure_slots SET ${assignments.join(', ')} WHERE slot = ?`, ...values, active);
        }
      }
      for (const update of input.memory_updates) {
        const { others } = (active === REALITY
          ? this.ctx.storage.sql.exec<{ others: number }>('SELECT COUNT(*) AS others FROM character_memories WHERE character <> ?', update.character)
          : this.ctx.storage.sql.exec<{ others: number }>('SELECT COUNT(*) AS others FROM slot_memories WHERE slot = ? AND character <> ?', active, update.character)
        ).one();
        if (others >= MAX_REMEMBERED_CHARACTERS) {
          throw new Error(`Not stored: this save already holds memories of ${MAX_REMEMBERED_CHARACTERS} characters, which is the limit. Use one of those characters.`);
        }
        if (active === REALITY) {
          this.ctx.storage.sql.exec(
            `INSERT INTO character_memories (character, records_json)
             VALUES (?, ?)
             ON CONFLICT(character) DO UPDATE SET records_json = excluded.records_json`,
            update.character,
            update.records_json,
          );
        } else {
          this.ctx.storage.sql.exec(
            'INSERT OR REPLACE INTO slot_memories (slot, character, records_json) VALUES (?, ?, ?)',
            active, update.character, update.records_json,
          );
        }
      }
      if (input.companion) {
        const { id, name, description } = input.companion;
        this.ctx.storage.sql.exec('INSERT INTO companions (id, name, description) VALUES (?, ?, ?)', id, name, description);
      }
      if (input.clear_media_bookmarks) this.ctx.storage.sql.exec('DELETE FROM media_bookmarks WHERE slot = ?', active);
      if (input.media_bookmark) {
        const { taskId, sourceSessionId, kind, saved } = input.media_bookmark;
        if (saved) {
          this.ctx.storage.sql.exec(
            'INSERT OR IGNORE INTO media_bookmarks (slot, task_id, session_id, kind, created_at) VALUES (?, ?, ?, ?, ?)',
            active, taskId, sourceSessionId, kind, Date.now(),
          );
        } else {
          this.ctx.storage.sql.exec('DELETE FROM media_bookmarks WHERE slot = ? AND task_id = ?', active, taskId);
        }
      }
      if (input.switch_to) this.switchSlot(active, input.switch_to);
      const current = this.activeKey();
      for (const key of bindings) this.bind(key, current);
      this.ctx.storage.sql.exec(
        'DELETE FROM slot_bindings WHERE rowid IN (SELECT rowid FROM slot_bindings ORDER BY rowid DESC LIMIT -1 OFFSET ?)',
        MAX_BINDINGS,
      );
      this.ctx.storage.sql.exec(
        `INSERT INTO operation_receipts (operation_id, stage, input_json, result_json, created_at)
         VALUES (?, ?, ?, ?, ?)`,
        input.operation_id,
        input.stage,
        input.input_json,
        input.result_json,
        Date.now(),
      );
      this.ctx.storage.sql.exec(
        `DELETE FROM operation_receipts
         WHERE rowid IN (
           SELECT rowid FROM operation_receipts
           ORDER BY created_at DESC
           LIMIT -1 OFFSET ?
         )`,
        MAX_RECEIPTS,
      );
      return { status: 'committed', result_json: input.result_json };
    });
    return JSON.stringify(result);
  }

  private switchSlot(from: string, target: NonNullable<UserStateCommitInput['switch_to']>): void {
    // A run that starts late still carries the departing save's thread or session.
    const save = JSON.parse(this.stateRow(from)?.save_json ?? 'null') as CanonicalSaveRecord | null;
    if (save?.game.adventure) this.bind(`session:${save.game.adventure.sessionId}`, from);
    for (const thread of [save?.game.adventure?.gmThreadId, save?.game.pendingGmThreadId]) {
      if (thread) this.bind(`thread:${thread}`, from);
    }
    const slot = slotKey(target.slot);
    if (target.slot) {
      if (target.save_json !== undefined) {
        this.ctx.storage.sql.exec(
          `INSERT INTO adventure_slots (slot, world_revision, save_json) VALUES (?, ?, ?)
           ON CONFLICT(slot) DO UPDATE SET world_revision = excluded.world_revision, save_json = excluded.save_json`,
          slot, target.world_revision, target.save_json,
        );
      } else {
        this.ctx.storage.sql.exec('UPDATE adventure_slots SET world_revision = ? WHERE slot = ?', target.world_revision, slot);
      }
    }
    this.ctx.storage.sql.exec('UPDATE active_slot SET slot = ? WHERE singleton = 1', slot);
    if (target.slot && isDraftWorld(target.slot.worldId)) this.dropOtherDrafts(target.slot.worldId);
  }

  /** Every change of a draft is another world, so its earlier saves can never go on. */
  private dropOtherDrafts(worldId: string): void {
    const { sql } = this.ctx.storage;
    for (const { slot } of sql.exec<{ slot: string }>('SELECT slot FROM adventure_slots').toArray()) {
      const other = parseSlot(slot)!.worldId;
      if (!isDraftWorld(other) || other === worldId) continue;
      // The bindings stay: they refuse a run that began in the old draft and is still going.
      for (const table of ['adventure_slots', 'slot_memories', 'media_bookmarks']) sql.exec(`DELETE FROM ${table} WHERE slot = ?`, slot);
    }
  }
}
