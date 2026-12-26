import type { CanonicalSaveRecord } from './canonical-save.ts';
import type { AdventureSlot, MediaBookmark, UserStateCommitInput, UserStateDO, UserStateSnapshot } from './user-state-do.ts';
import type { PlayerCompanion } from '../src/types.ts';

export interface PendingTurn {
  kind: 'resolution';
  operation_id: string;
  action: string;
  check_result: Record<string, unknown>;
  resolution: Record<string, unknown>;
  turn_context: {
    action: string;
    action_kind: string;
    outcome: string;
    check: Record<string, unknown>;
  };
}

export interface UserStateStageContext {
  readonly version: number;
  /** The companion adventure this stage reads and writes, or null for the reality save. */
  readonly active: AdventureSlot | null;
  readonly worldRevision: number | null;
  save: CanonicalSaveRecord | null;
  pending: PendingTurn | null;
  /** How this operation reached an opening; see `openingOf`. */
  opening(): Promise<'opened' | 'attached' | null>;
  getCharacterMemories<T>(character: string): Promise<T[]>;
  setCharacterMemories(character: string, records: unknown[]): void;
  getCompanions(): Promise<PlayerCompanion[]>;
  addCompanion(companion: PlayerCompanion): void;
  getMediaBookmarks(): Promise<MediaBookmark[]>;
  setMediaBookmark(bookmark: MediaBookmark, saved: boolean): void;
  clearMediaBookmarks(): void;
  getSlot(slot: AdventureSlot): Promise<{ worldRevision: number; save: CanonicalSaveRecord } | null>;
  /** Make another save active when this stage commits; the current save is kept exactly as stored. */
  switchTo(target: { slot: AdventureSlot; worldRevision: number; save?: CanonicalSaveRecord } | null): void;
}

type UserStateStub = Pick<DurableObjectStub<UserStateDO>,
  'getSnapshotJson' | 'getReceiptJson' | 'getCharacterMemories' | 'clearUserData' | 'commitStageJson'
  | 'isBoundElsewhere' | 'getCompanionsJson' | 'getSlotJson' | 'getMediaBookmarksJson'> & Partial<Disposable>;

export type UserStateNamespace = {
  getByName(uid: string): UserStateStub;
};

export async function withUserStateStub<T>(
  namespace: UserStateNamespace,
  uid: string,
  execute: (stub: UserStateStub) => Promise<T>,
): Promise<T> {
  const stub = await namespace.getByName(uid);
  try {
    return await execute(stub);
  } finally {
    // Remote service bindings return disposable RpcTargets; native DO stubs do not.
    stub[Symbol.dispose]?.();
  }
}

const OPERATION_ID_PATTERN = /^[A-Za-z0-9._:-]{1,128}$/u;
const MAX_COMMIT_ATTEMPTS = 4;

export class OperationIdMismatch extends Error {
  readonly expectedOperationId: string;

  constructor(expectedOperationId: string) {
    super('operation_id does not match the trusted Shell operation.');
    this.name = 'OperationIdMismatch';
    this.expectedOperationId = expectedOperationId;
  }
}

/** A request that conflicts with the player's current state; nothing was written. */
export class StateConflict extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = 'StateConflict';
    this.code = code;
  }
}

export function sameSlot(left: AdventureSlot | null, right: AdventureSlot | null): boolean {
  return left?.worldId === right?.worldId && left?.companionId === right?.companionId;
}

// Runs after the read it protects: a run from another save must not see or change the active one.
async function assertBoundHere(stub: UserStateStub, bindings: string[]): Promise<void> {
  if (bindings.length && await stub.isBoundElsewhere(JSON.stringify(bindings))) throw slotChanged();
}

function slotChanged(): StateConflict {
  return new StateConflict('slot_changed', 'The player switched to another save. This request belongs to the previous save and was not applied; stop this run and do not retry it.');
}

/**
 * How this operation reached an opening. One that `opened` the adventure ran before the player could see it.
 * One that only `attached` its thread may present the opening or carry the player's first action.
 */
export async function openingOf(stub: UserStateStub, operationId: string): Promise<'opened' | 'attached' | null> {
  for (const stage of ['apply-gm-resolution', 'start-adventure']) {
    const receiptJson = await stub.getReceiptJson(operationId, stage);
    const result = receiptJson && JSON.parse((JSON.parse(receiptJson) as { result_json: string }).result_json);
    if (result?.awaiting_player) return result.resumed ? 'attached' : 'opened';
  }
  return null;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, entry]) => [key, canonicalize(entry)]),
  );
}

function stableJson(value: unknown): string {
  return JSON.stringify(canonicalize(value));
}

export function requireOperationId(
  args: Record<string, unknown>,
  trustedOperationId: string | null,
  resumableOperationId: string | null = null,
): string {
  const argumentOperationId = typeof args.operation_id === 'string' ? args.operation_id.trim() : '';
  if (!OPERATION_ID_PATTERN.test(argumentOperationId)) {
    throw new Error('operation_id is required and must contain only safe identifier characters.');
  }
  if (trustedOperationId !== null) {
    if (!OPERATION_ID_PATTERN.test(trustedOperationId)) {
      throw new Error('Trusted operation id is invalid.');
    }
    if (argumentOperationId !== trustedOperationId && argumentOperationId !== resumableOperationId) {
      throw new OperationIdMismatch(trustedOperationId);
    }
  }
  return argumentOperationId;
}

export function requireIdempotencyKey(value: string | null): string {
  const key = value?.trim() ?? '';
  if (!OPERATION_ID_PATTERN.test(key)) {
    throw new Error('Idempotency-Key is required and must contain only safe identifier characters.');
  }
  return key;
}

export function beginOperationId(trustedOperationId: string | null): string {
  if (trustedOperationId !== null) {
    if (!OPERATION_ID_PATTERN.test(trustedOperationId)) {
      throw new Error('Trusted operation id is invalid.');
    }
    return trustedOperationId;
  }
  return crypto.randomUUID();
}

/**
 * A checked turn waits for its commit only while its own adventure runs, and ends with it. Player commands may change
 * the save meanwhile: the commit applies the check to the save as it is then.
 */
function openTurn(save: CanonicalSaveRecord | null, pending: PendingTurn | null): PendingTurn | null {
  return pending && pending.check_result.adventure_session_id !== save?.game.adventure?.sessionId ? null : pending;
}

export async function readUserState(
  namespace: UserStateNamespace,
  uid: string,
  bindings: string[] = [],
): Promise<UserStateSnapshot> {
  return withUserStateStub(namespace, uid, async (stub) => {
    const snapshot = JSON.parse(await stub.getSnapshotJson()) as UserStateSnapshot;
    await assertBoundHere(stub, bindings);
    return { ...snapshot, pending: openTurn(snapshot.save, snapshot.pending) };
  });
}

export async function readCompanions(
  namespace: UserStateNamespace,
  uid: string,
): Promise<{ companions: PlayerCompanion[]; active: AdventureSlot | null }> {
  return withUserStateStub(namespace, uid, async (stub) => JSON.parse(await stub.getCompanionsJson()));
}

export async function readUserCharacterMemories<T>(
  namespace: UserStateNamespace,
  uid: string,
  character: string,
  bindings: string[],
): Promise<T[]> {
  return withUserStateStub(namespace, uid, async (stub) => {
    const records = JSON.parse(await stub.getCharacterMemories(character)) as T[];
    await assertBoundHere(stub, bindings);
    return records;
  });
}

export async function runOperationStage<T>(input: {
  namespace: UserStateNamespace;
  uid: string;
  operationId: string;
  stage: string;
  arguments: Record<string, unknown>;
  execute: (state: UserStateStageContext) => Promise<T>;
  shouldCommit?: (result: T) => boolean;
  /** Answers a used stage that is called again with other arguments; without an answer the call is refused. */
  onReused?: (first: T) => T | undefined;
  /** `save` acts on one save and never retries into another; `switch` changes the active save; `account` ignores it. */
  scope?: 'save' | 'switch' | 'account';
  /** GM thread and adventure session keys the request came from. */
  bindings?: string[];
  /** The save the client believes is active. */
  expectedActive?: AdventureSlot | null;
}): Promise<T> {
  return withUserStateStub(input.namespace, input.uid, async (stub) => {
    const inputJson = stableJson(input.arguments);
    const scope = input.scope ?? 'save';
    const bindings = scope === 'account' ? [] : [`op:${input.operationId}`, ...(input.bindings ?? [])];
    let started: AdventureSlot | null | undefined;

    for (let attempt = 0; attempt < MAX_COMMIT_ATTEMPTS; attempt += 1) {
      const snapshot = JSON.parse(await stub.getSnapshotJson()) as UserStateSnapshot;
      if (input.expectedActive !== undefined && !sameSlot(input.expectedActive, snapshot.active)) {
        throw new StateConflict('active_slot_mismatch', 'The request was made for a save that is no longer active.');
      }
      if (started === undefined) started = snapshot.active;
      else if (scope === 'save' && !sameSlot(started, snapshot.active)) throw slotChanged();
      await assertBoundHere(stub, bindings);
      const receiptJson = await stub.getReceiptJson(input.operationId, input.stage);
      const receipt = receiptJson === null ? null : JSON.parse(receiptJson) as {
        input_json: string;
        result_json: string;
      };
      if (receipt) {
        const first = JSON.parse(receipt.result_json) as T;
        if (receipt.input_json !== inputJson) {
          const answer = input.onReused?.(first);
          if (answer !== undefined) return answer;
          throw new StateConflict('idempotency_key_reused', `Operation stage ${input.stage} was already used with different arguments.`);
        }
        return first;
      }

      const originalSaveJson = JSON.stringify(snapshot.save);
      const originalPendingJson = JSON.stringify(snapshot.pending);
      const memoryUpdates = new Map<string, unknown[]>();
      let companion: PlayerCompanion | undefined;
      let mediaBookmark: UserStateCommitInput['media_bookmark'];
      let clearBookmarks = false;
      let switchTarget: UserStateCommitInput['switch_to'];
      const state: UserStateStageContext = {
        version: snapshot.version,
        active: snapshot.active,
        worldRevision: snapshot.worldRevision,
        save: snapshot.save,
        pending: openTurn(snapshot.save, snapshot.pending),
        opening: () => openingOf(stub, input.operationId),
        getCharacterMemories: async <U>(character: string): Promise<U[]> => {
          const updated = memoryUpdates.get(character);
          if (updated) return updated as U[];
          return JSON.parse(await stub.getCharacterMemories(character)) as U[];
        },
        setCharacterMemories: (character, records) => {
          memoryUpdates.set(character, records);
        },
        getCompanions: async () => JSON.parse(await stub.getCompanionsJson()).companions,
        addCompanion: (added) => { companion = added; },
        getMediaBookmarks: async () => JSON.parse(await stub.getMediaBookmarksJson()).bookmarks,
        setMediaBookmark: (bookmark, saved) => { mediaBookmark = { ...bookmark, saved }; },
        clearMediaBookmarks: () => { clearBookmarks = true; },
        getSlot: async (slot) => JSON.parse(await stub.getSlotJson(JSON.stringify(slot)) ?? 'null'),
        switchTo: (target) => {
          switchTarget = target
            ? { slot: target.slot, world_revision: target.worldRevision, save_json: target.save && JSON.stringify(target.save) }
            : { slot: null };
        },
      };
      const result = await input.execute(state);
      if (input.shouldCommit && !input.shouldCommit(result)) return result;
      const resultJson = JSON.stringify(result);
      const saveJson = JSON.stringify(state.save);
      const pending = openTurn(state.save, state.pending);
      const pendingJson = JSON.stringify(pending);
      const committed = JSON.parse(await stub.commitStageJson(JSON.stringify({
        expected_version: snapshot.version,
        operation_id: input.operationId,
        stage: input.stage,
        input_json: inputJson,
        result_json: resultJson,
        ...(saveJson !== originalSaveJson ? { save_json: state.save === null ? null : saveJson } : {}),
        ...(pendingJson !== originalPendingJson ? { pending_json: pending === null ? null : pendingJson } : {}),
        memory_updates: [...memoryUpdates].map(([character, records]) => ({
          character,
          records_json: JSON.stringify(records),
        })),
        bindings,
        switch_to: switchTarget,
        companion,
        media_bookmark: mediaBookmark,
        ...(clearBookmarks ? { clear_media_bookmarks: true } : {}),
      } satisfies UserStateCommitInput))) as { status: 'committed' | 'replayed' | 'conflict' | 'slot_changed'; result_json?: string };
      if (committed.status === 'slot_changed') throw slotChanged();
      if (committed.status !== 'conflict') {
        return JSON.parse(committed.result_json ?? 'null') as T;
      }
    }

    throw new Error('Canonical user state changed concurrently; retry the operation.');
  });
}
