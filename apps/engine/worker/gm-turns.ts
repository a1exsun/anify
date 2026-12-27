import { promptRef } from './prompt-runtime.ts';
import { KvDataProvider } from '../src/adapters/server/KvDataProvider.ts';
import type { AdventureResolution, AdventureRuleDelta } from '../src/types.ts';
import { currentPrologueStep, type PrologueStep, prologueResolution, runningPrologue } from '../src/app/adventure/prologue.ts';
import type { AuthPayload } from './auth.ts';
import { applyCanonicalGmResolution, startCanonicalAdventure } from './game-runtime.ts';
import {
  beginOperationId,
  openingOf,
  OperationIdMismatch,
  readUserState,
  withUserStateStub,
  requireOperationId,
  runOperationStage,
  type PendingTurn,
} from './operation-store.ts';
import { stampTurnEntry, normalTurnEntry, openingTurnEntry, turnEntryErrors } from './turn-entry.ts';
import { changedFields, type CanonicalSaveRecord, PARTIAL_SAVE } from './canonical-save.ts';
import { partyContext } from './party-context.ts';
import { refuseOtherTasks, getContext } from './story-context.ts';
import {
  type ToolResult,
  objectParam,
  stringArg,
  requiredString,
  integerArg,
  optionalStringArray,
  optionalItemGrants,
  optionalQuestOffers,
} from './tool-args.ts';

const GM_THREAD_ID_PATTERN = /^gm:[A-Za-z0-9:._+-]{1,157}$/u;
const AWAITING_PLAYER = 'The opening is saved and the player has not acted yet. Reply now with the saved narration and choices, then stop.';
const ATTACHED_OPENING = 'The opening is saved. If the player has not acted yet, reply now with the saved narration and choices, then stop. Only a message with the player\'s own action is played as a turn.';
const OPENING_FIELDS = ['type', 'narrative', 'choices'];

type RollCheckInput = {
  dc?: unknown;
  modifier?: unknown;
  advantage?: unknown;
  actor?: unknown;
  action?: unknown;
  ability?: unknown;
  stakes?: unknown;
  secret?: unknown;
};

export class GmResolutionRejected extends Error {
  readonly details: {
    code: string;
    message: string;
    operation_id: string;
    pending_kind?: PendingTurn['kind'] | null;
    next_step: { tool?: string; arguments?: Record<string, unknown>; instruction: string };
  };

  constructor(details: GmResolutionRejected['details']) {
    super(details.message);
    this.name = 'GmResolutionRejected';
    this.details = details;
  }
}

function awaitingPlayer(operationId: string, opening: 'opened' | 'attached' = 'opened'): GmResolutionRejected {
  return new GmResolutionRejected({
    code: 'GM_AWAIT_PLAYER',
    message: `${opening === 'opened' ? AWAITING_PLAYER : ATTACHED_OPENING} Nothing was rolled or committed.`,
    operation_id: operationId,
    next_step: {
      instruction: opening === 'opened'
        ? 'Do not call roll_check or anify_apply_gm_resolution again in this run; reply now. After the player\'s next message, call roll_check without an operation_id.'
        : 'Do not commit the opening again. A bare Anify-GM invocation is not a player action: reply now. If the message does contain the player\'s action, that action still needs its own check before a commit.',
    },
  });
}

function adventureSetupRequired(save: CanonicalSaveRecord, operationId: string, message?: string): GmResolutionRejected {
  return new GmResolutionRejected({
    code: 'GM_ADVENTURE_REQUIRED',
    message: message ?? `No active adventure exists. The initialized save's selected area is ${save.game.currentAreaId}; no opening or player action has been committed for a new adventure.`,
    operation_id: operationId,
    pending_kind: null,
    next_step: {
      tool: 'anify_start_adventure',
      arguments: save.game.adventure
        ? { operation_id: operationId, session_intent: 'resume' }
        : { operation_id: operationId, session_intent: 'new', area_id: save.game.currentAreaId },
      instruction: save.game.adventure
        ? promptRef('engine.protocol.001')
        : promptRef('engine.protocol.002'),
    },
  });
}

export async function startAdventure(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  gmThreadHeader: string | null,
): Promise<ToolResult> {
  const operationId = requireOperationId(args, trustedOperationId);
  const shellGmThreadId = gmThreadHeader?.trim() ?? null;
  if (shellGmThreadId !== null && !GM_THREAD_ID_PATTERN.test(shellGmThreadId)) {
    throw new Error('Invalid Shell GM thread id.');
  }
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'start-adventure',
    bindings: shellGmThreadId ? [`thread:${shellGmThreadId}`] : [],
    arguments: { ...args, ...(shellGmThreadId ? { shell_gm_thread_id: shellGmThreadId } : {}) },
    execute: async (state) => {
      const supportedFields = new Set(['operation_id', 'session_intent', 'area_id', 'gm_thread_id']);
      const unsupportedFields = Object.keys(args).filter((field) => !supportedFields.has(field));
      if (unsupportedFields.length > 0) {
        throw new Error(`anify_start_adventure contains unsupported fields: ${unsupportedFields.join(', ')}.`);
      }
      const save = state.save;
      if (!save) {
        throw new Error('Canonical save is not initialized. Run anify_save_initialize first.');
      }
      // A companion adventure only accepts the thread Engine reserved for it, so a late run from another save cannot claim it.
      if (save.game.companion && shellGmThreadId && !save.game.adventure?.gmThreadId && shellGmThreadId !== save.game.pendingGmThreadId) {
        throw new Error('Shell GM thread is not the one reserved for this companion adventure. Start the run with save.game.pendingGmThreadId.');
      }
      const intent = stringArg(args.session_intent, '');
      if (intent === 'resume') {
        if (!save.game.adventure) throw adventureSetupRequired(save, operationId);
        const forbiddenResumeFields = ['area_id', 'gm_thread_id'];
        if (forbiddenResumeFields.some((field) => args[field] !== undefined)) {
          throw new Error('Resume must not override the active adventure fields.');
        }
        // The run that attaches the prologue usually only presents its opening, but it carries the player's action if that run failed.
        const presentsOpening = save.game.adventure.prologueStep !== null && shellGmThreadId !== null
          && !save.game.adventure.gmThreadId && !state.pending;
        if (shellGmThreadId) {
          if (save.game.adventure.gmThreadId && save.game.adventure.gmThreadId !== shellGmThreadId) {
            throw new Error('Shell GM thread does not match the active adventure.');
          }
          if (!save.game.adventure.gmThreadId) {
            save.game.adventure.gmThreadId = shellGmThreadId;
            delete save.game.pendingGmThreadId;
            save.updated_at = new Date().toISOString();
          }
        }
        const { adventure, resumeCheckpoint } = save.game;
        const prologue = await loadPrologue(save, env);
        return {
          resumed: true,
          ...(presentsOpening ? { awaiting_player: ATTACHED_OPENING } : {}),
          ...(prologue ? { prologueGuide: prologue.prologueGuide } : {}),
          save_note: PARTIAL_SAVE,
          save: { game: { resumeCheckpoint, adventure } },
        };
      }
      if (intent !== 'new') throw new Error('session_intent must be new or resume.');

      const worldId = save.game.worldId;
      const language = save.game.language;
      const areaId = typeof args.area_id === 'string' ? args.area_id.trim() : '';
      if (!areaId) throw adventureSetupRequired(save, operationId);
      const requestedGmThreadId = typeof args.gm_thread_id === 'string' && args.gm_thread_id.trim()
        ? args.gm_thread_id.trim()
        : null;
      if (shellGmThreadId && requestedGmThreadId && shellGmThreadId !== requestedGmThreadId) {
        throw new Error('gm_thread_id does not match the Shell GM thread.');
      }
      const before = structuredClone(save.game);
      const enterResult = await startCanonicalAdventure({
        provider: new KvDataProvider(env.WORLD_DATA),
        record: save,
        areaId,
        gmThreadId: shellGmThreadId ?? requestedGmThreadId,
      });
      if (!enterResult.success) {
        throw adventureSetupRequired(save, operationId, `${enterResult.message} Follow next_step using canonical identifiers, not display names.`);
      }

      const context = await getContext({ world_id: worldId, area_id: areaId, language }, save, env);
      const now = new Date().toISOString();
      save.updated_at = now;
      state.save = save;
      const opened = save.game.adventure?.phase === 'active';
      const party = partyContext(save);
      const prologue = await loadPrologue(save, env);
      return {
        started: true,
        operation_id: operationId,
        ...(opened ? { awaiting_player: AWAITING_PLAYER } : {}),
        ...(party ? { party } : {}),
        ...(prologue ? { prologueGuide: prologue.prologueGuide } : {}),
        save_note: PARTIAL_SAVE,
        // Only Engine knows the opening it committed itself; the GM writes every other turn.
        save: { game: changedFields(before, save.game), ...(opened ? { turn_log: save.turn_log.slice(-1) } : {}) },
        context,
      };
    },
  });
}

export async function beginOperation(
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = beginOperationId(trustedOperationId);
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'begin-operation',
    arguments: {},
    bindings,
    execute: async (state) => ({
      operation_id: state.pending?.operation_id ?? operationId,
      initialized: state.save !== null,
      ...await projectPendingTurn(state, env),
      save: state.save,
    }),
  });
}

export async function resolveTrustedOperationId(
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
): Promise<string | null> {
  if (trustedOperationId === null) return null;
  return withUserStateStub(env.USER_STATE, user.uid, async (stub) => {
    for (const stage of ['roll-check', 'begin-operation']) {
      const receiptJson = await stub.getReceiptJson(trustedOperationId, stage);
      if (receiptJson === null) continue;
      const receipt = JSON.parse(receiptJson) as { result_json: string };
      const result = JSON.parse(receipt.result_json) as { operation_id?: unknown };
      if (typeof result.operation_id === 'string') return result.operation_id;
    }
    return trustedOperationId;
  });
}

export async function getPendingTurn(user: AuthPayload, env: Env, bindings: string[]): Promise<ToolResult> {
  return projectPendingTurn(await readUserState(env.USER_STATE, user.uid, bindings), env);
}

async function projectPendingTurn({ pending, save }: { pending: PendingTurn | null; save: CanonicalSaveRecord | null }, env: Env): Promise<ToolResult> {
  if (pending === null) return { pending: false, turn: null };
  return {
    pending: true,
    turn: {
      kind: pending.kind,
      operation_id: pending.operation_id,
      action: pending.action,
      check_result: pending.check_result,
      action_kind: pending.turn_context.action_kind,
      outcome: pending.turn_context.outcome,
      ruleAdvice: buildRuleAdvice(pending.turn_context.action_kind, pending.turn_context.outcome),
      ...await loadPrologue(save, env),
    },
  };
}

/**
 * The step that the current player turn plays with the guide of its prologue, or null in any other adventure.
 * The guide is long, so a run gets it only where a conversation can begin: on a start, a resume or a turn that another run left unfinished.
 */
async function loadPrologue(save: CanonicalSaveRecord | null, env: Env): Promise<{ prologueStep: PrologueStep; prologueGuide: string } | null> {
  if (typeof save?.game.adventure?.prologueStep !== 'number') return null;
  const prologue = runningPrologue(await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language), save.game.adventure);
  return prologue && { prologueStep: currentPrologueStep(prologue, save.game), prologueGuide: prologue.guide };
}

export async function rollCheck(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  gmThreadHeader: string | null,
): Promise<ToolResult> {
  let operationId: string;
  try {
    operationId = args.operation_id === undefined
      ? beginOperationId(trustedOperationId)
      : requireOperationId(args, trustedOperationId);
  } catch (error) {
    if (!(error instanceof OperationIdMismatch)) throw error;
    if (await withUserStateStub(env.USER_STATE, user.uid, (stub) => openingOf(stub, error.expectedOperationId)) === 'opened') {
      throw awaitingPlayer(error.expectedOperationId);
    }
    throw new GmResolutionRejected({
      code: 'GM_OPERATION_MISMATCH',
      message: 'This new action used a previous Shell run\'s operation_id. No check was rolled.',
      operation_id: error.expectedOperationId,
      next_step: {
        tool: 'roll_check',
        arguments: { ...args, operation_id: error.expectedOperationId },
        instruction: promptRef('engine.protocol.022'),
      },
    });
  }
  const supported = new Set(['operation_id', 'adventure_session_id', 'revision', 'action', 'actor', 'ability', 'advantage', 'dc', 'modifier', 'secret', 'stakes']);
  const unsupported = Object.keys(args).filter((key) => !supported.has(key));
  if (unsupported.length > 0) throw new Error(`roll_check contains unsupported fields: ${unsupported.join(', ')}.`);
  const input = args as RollCheckInput;
  const dc = integerArg(input.dc, 'dc');
  const modifier = integerArg(input.modifier ?? 0, 'modifier');
  const advantage = stringArg(input.advantage, 'normal');
  if (!['normal', 'advantage', 'disadvantage'].includes(advantage)) {
    throw new Error('advantage must be normal, advantage, or disadvantage.');
  }
  if (dc < 1 || dc > 40) {
    throw new Error('dc must be between 1 and 40.');
  }
  if (modifier < -20 || modifier > 20) {
    throw new Error('modifier must be between -20 and 20.');
  }

  const sessionId = requiredString(args.adventure_session_id, 'adventure_session_id');
  const revision = integerArg(args.revision, 'revision');
  if (revision < 0) throw new Error('revision must be non-negative.');
  const action = requiredString(input.action, 'action');
  const ability = requiredString(input.ability, 'ability');
  const stakes = requiredString(input.stakes, 'stakes');
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'roll-check',
    bindings: [`session:${sessionId}`, ...(gmThreadHeader?.trim() ? [`thread:${gmThreadHeader.trim()}`] : [])],
    arguments: { ...args, operation_id: operationId, ...(gmThreadHeader ? { shell_gm_thread_id: gmThreadHeader } : {}) },
    shouldCommit: (result) => result.status !== 'state_changed',
    execute: async (state) => {
      const save = state.save;
      if (gmThreadHeader && (!GM_THREAD_ID_PATTERN.test(gmThreadHeader)
        || save?.game.adventure?.gmThreadId !== gmThreadHeader)) {
        throw new Error('Shell GM thread does not match the active adventure. Resume the canonical session before rolling.');
      }
      if (state.pending) {
        return {
          status: 'recovered',
          operation_id: state.pending.operation_id,
          ...state.pending.check_result,
          actionKind: state.pending.turn_context.action_kind,
          ruleAdvice: buildRuleAdvice(state.pending.turn_context.action_kind, state.pending.turn_context.outcome),
          ...await loadPrologue(save, env),
          save,
        };
      }
      if (await state.opening() === 'opened') throw awaitingPlayer(operationId);
      if (!save?.game.adventure || save.game.adventure.sessionId !== sessionId
        || save.game.resumeCheckpoint.revision !== revision) {
        return {
          status: 'state_changed',
          operation_id: operationId,
          next_step: save?.game.adventure?.phase === 'active' ? {
            tool: 'roll_check',
            arguments: {
              ...args,
              operation_id: operationId,
              adventure_session_id: save.game.adventure.sessionId,
              revision: save.game.resumeCheckpoint.revision,
            },
            instruction: promptRef('engine.protocol.023'),
          } : {
            tool: 'anify_begin_operation',
            arguments: {},
            instruction: promptRef('engine.protocol.024'),
          },
          initialized: save !== null,
          save,
        };
      }
      if (save.game.adventure.phase === 'opening') throw new Error('Commit the one-time opening before rolling.');
      if (save.game.battleState) throw new Error('Use deterministic battle actions during an active battle.');
      const rolls = advantage === 'normal' ? [rollD20()] : [rollD20(), rollD20()];
      const kept = advantage === 'advantage'
        ? Math.max(...rolls)
        : advantage === 'disadvantage'
          ? Math.min(...rolls)
          : rolls[0];
      const total = kept + modifier;
      const result = {
        operation_id: operationId,
        check_id: crypto.randomUUID(),
        timestamp: new Date().toISOString(),
        uid: user.uid,
        adventure_session_id: save.game.adventure.sessionId,
        revision: save.game.resumeCheckpoint.revision,
        actor: stringArg(input.actor, 'party'),
        action,
        ability,
        stakes,
        secret: input.secret === true,
        dc,
        modifier,
        advantage,
        rolls,
        kept_roll: kept,
        total,
        margin: total - dc,
        outcome: classifyOutcome(kept, total, dc),
      };
      const { outcome } = result;
      const prologueStep = (await loadPrologue(save, env))?.prologueStep;
      const kind = classifyAction(action);
      // Only a step of the prologue starts its battles, whatever the player tries.
      const actionKind = prologueStep && kind === 'combat' ? 'general' : kind;
      state.pending = {
        kind: 'resolution',
        operation_id: operationId,
        action,
        check_result: result,
        resolution: { type: 'adventure', narrative: '', choices: [], ruleDelta: buildRuleDeltas(actionKind, outcome) },
        turn_context: { action, action_kind: actionKind, outcome, check: result },
      };
      const party = partyContext(save);
      return { ...result, status: 'resolved', actionKind, ruleAdvice: buildRuleAdvice(actionKind, outcome),
        ...(prologueStep ? { prologueStep } : {}), ...(party ? { party } : {}) };
    },
  });
}

function classifyAction(action: string): string {
  const normalized = action.toLowerCase();
  const combatVerb = /\b(?:attack(?:s|ed|ing)?|fight(?:s|ing)?|fought|strike(?:s|ing)?|struck|battle(?:s|d|ing)?|combat|kill(?:s|ed|ing)?|slash(?:es|ed|ing)?|cast(?:s|ing)?)\b/;
  const hostileActor = /\b(?:enemy|enemies|foe|foes|monster|monsters|beast|beasts|wolf|wolves|goblin|goblins|raider|raiders)\b/;
  const hostileMove = /\b(?:rush(?:es|ed|ing)?|charge(?:s|d|ing)?|lunge(?:s|d|ing)?|ambush(?:es|ed|ing)?)\b/;
  if (combatVerb.test(normalized) || (hostileActor.test(normalized) && hostileMove.test(normalized))) return 'combat';
  if (/\b(?:search(?:es|ed|ing)?|investigat(?:e|es|ed|ing)|inspect(?:s|ed|ing)?|look(?:s|ed|ing)?|stud(?:y|ies|ied|ying)|track(?:s|ed|ing)?|listen(?:s|ed|ing)?)\b/.test(normalized)) return 'investigate';
  if (/\b(?:talk(?:s|ed|ing)?|ask(?:s|ed|ing)?|persuad(?:e|es|ed|ing)|negotiat(?:e|es|ed|ing)|comfort(?:s|ed|ing)?|threaten(?:s|ed|ing)?)\b/.test(normalized)) return 'social';
  if (/\b(?:rest(?:s|ed|ing)?|heal(?:s|ed|ing)?|recover(?:s|ed|ing)?|camp(?:s|ed|ing)?|sleep(?:s|ing)?|slept)\b/.test(normalized)) return 'recover';
  if (/\b(?:travel(?:s|ed|ing)?|move(?:s|d|ing)?|enter(?:s|ed|ing)?|leave(?:s|d|ing)?|left|go|goes|went|going|cross(?:es|ed|ing)?|climb(?:s|ed|ing)?|sneak(?:s|ed|ing)?|snuck)\b/.test(normalized)) return 'movement';
  return 'general';
}

function rollD20(): number {
  return Math.floor(Math.random() * 20) + 1;
}

function classifyOutcome(keptRoll: number, total: number, dc: number): string {
  if (keptRoll === 20) return 'critical_success';
  if (keptRoll === 1) return 'critical_failure';
  return total >= dc ? 'success' : 'failure';
}

/** The publication check of worlds refuses these flags for a task (`ENGINE_FLAG` in module-contract), so add a new one there too. */
function buildRuleDeltas(actionKind: string, outcome: string): AdventureRuleDelta {
  const success = outcome === 'success' || outcome === 'critical_success';
  const critical = outcome === 'critical_success';
  if (actionKind === 'combat') {
    return success
      ? {
        player: { exp: critical ? 25 : 10, gold: critical ? 20 : 8 },
        inventory: [],
        flags: ['combat-progressed'],
      }
      : {
        player: { hp: -10 },
        inventory: [],
        flags: ['combat-complication'],
      };
  }
  if (actionKind === 'recover') {
    return {
      player: { hp: critical ? 30 : 15, mp: success ? 10 : 0 },
      inventory: [],
      flags: ['recovered'],
    };
  }
  if (actionKind === 'investigate') {
    return success
      ? {
        player: {},
        inventory: [],
        flags: ['clue-found'],
      }
      : {
        player: {},
        inventory: [],
        flags: ['investigation-cost'],
      };
  }
  return {
    player: {},
    inventory: [],
    flags: success ? ['action-progressed'] : ['action-complication'],
  };
}

function buildRuleAdvice(actionKind: string, outcome: string) {
  if (outcome === 'critical_success') return promptRef('engine.rule.critical_success', { actionKind });
  if (outcome === 'critical_failure') return promptRef('engine.rule.critical_failure', { actionKind });
  if (outcome === 'failure') return promptRef('engine.rule.failure', { actionKind });
  return promptRef('engine.rule.success', { actionKind });
}

export async function applyGmResolution(
  args: Record<string, unknown>,
  user: AuthPayload,
  env: Env,
  trustedOperationId: string | null,
  bindings: string[],
): Promise<ToolResult> {
  const operationId = await requireCurrentOrPendingOperationId(
    args,
    trustedOperationId,
    user,
    env,
    'resolution',
    bindings,
  );
  return runOperationStage({
    namespace: env.USER_STATE,
    uid: user.uid,
    operationId,
    stage: 'apply-gm-resolution',
    arguments: args,
    bindings,
    onReused: (first: ToolResult) => {
      if (!first.awaiting_player) return undefined;
      // A reworded opening is still the same opening; anything more is a turn the player never took.
      if (Object.keys(objectParam(args.resolution)).every((key) => OPENING_FIELDS.includes(key))) return first;
      throw awaitingPlayer(operationId);
    },
    execute: async (state) => {
      const supportedFields = new Set(['operation_id', 'resolution']);
      const unsupportedFields = Object.keys(args).filter((field) => !supportedFields.has(field));
      if (unsupportedFields.length > 0) {
        throw new Error(`anify_apply_gm_resolution contains unsupported fields: ${unsupportedFields.join(', ')}.`);
      }
      const save = state.save;
      if (!save) throw new Error('Canonical save is not initialized. Run anify_save_initialize first.');
      if (!save.game.adventure) throw adventureSetupRequired(save, operationId);
      if (!args.resolution || typeof args.resolution !== 'object' || Array.isArray(args.resolution)) {
        throw new Error('resolution must be a JSON object. Pass {"type":"adventure","narrative":"...","choices":["...","...","..."]} directly as resolution.');
      }
      const resolutionInput = objectParam(args.resolution);
      if (resolutionInput.type !== 'adventure') {
        throw new Error('Only canonical adventure resolutions are accepted from the GM.');
      }
      const engineOwnedFields = ['revision', 'ruleDelta'].filter((field) => Object.hasOwn(resolutionInput, field));
      if (engineOwnedFields.length > 0) {
        throw new Error(`resolution contains Engine-owned fields: ${engineOwnedFields.join(', ')}.`);
      }
      const openingPending = save.game.adventure.phase === 'opening';
      const revision = save.game.resumeCheckpoint.revision;
      const turnAreaId = save.game.adventure.areaId;
      const narrative = requiredString(resolutionInput.narrative, 'resolution.narrative');
      const prologueStep = (await loadPrologue(save, env))?.prologueStep;
      const stepEndsTurn = Boolean(prologueStep?.effects.battle || prologueStep?.effects.end);
      // Such a step leaves nothing to choose, whatever the GM wrote.
      const choices = stepEndsTurn ? [] : Array.isArray(resolutionInput.choices)
        ? resolutionInput.choices.map(String).map((value) => value.trim()).filter(Boolean)
        : [];
      const storyFlags = optionalStringArray(resolutionInput.flags, 'resolution.flags');
      const items = optionalItemGrants(resolutionInput.items, 'resolution.items');
      const questOffers = optionalQuestOffers(resolutionInput.questOffers, 'resolution.questOffers');
      const gold = resolutionInput.gold === undefined
        ? undefined
        : integerArg(resolutionInput.gold, 'resolution.gold');
      const battle = objectParam(resolutionInput.battle);
      const adventureEnd = objectParam(resolutionInput.adventureEnd);
      const pending = state.pending;
      if (openingPending && (choices.length !== 3 || Object.keys(resolutionInput).some((key) => !OPENING_FIELDS.includes(key)))) {
        throw new GmResolutionRejected({
          code: 'GM_OPENING_REQUIRED',
          message: 'This is the opening, not a completed player action. Establish the scene and exactly three choices; do not end the adventure, start combat, or grant effects during the opening.',
          operation_id: operationId,
          pending_kind: pending?.kind ?? null,
          next_step: {
            tool: 'anify_apply_gm_resolution',
            arguments: { operation_id: operationId, resolution: { type: 'adventure', narrative } },
            instruction: promptRef('engine.protocol.019'),
          },
        });
      }
      const startsBattle = Object.keys(battle).length > 0;
      const endsAdventure = Object.keys(adventureEnd).length > 0;
      if (
        pending?.kind === 'resolution'
        && pending.turn_context.action_kind === 'combat'
        && !startsBattle
        // Without any enemy no battle can start, so the story must be able to end the turn.
        && (await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language)).enemies?.length
      ) {
        throw new Error('Combat resolutions must start an Engine battle. Provide resolution.battle and no choices.');
      }
      if (prologueStep && pending?.operation_id === operationId && (items?.length || gold !== undefined || questOffers?.length || startsBattle || endsAdventure)) {
        throw new GmResolutionRejected({
          code: 'GM_PROLOGUE_EFFECTS',
          message: `This is step ${prologueStep.step} of ${prologueStep.of} of the prologue, and Engine itself carries out its effects: ${JSON.stringify(prologueStep.effects)}. The GM cannot add items, gold, questOffers, battle or adventureEnd.`,
          operation_id: operationId,
          pending_kind: pending.kind,
          next_step: {
            tool: 'anify_apply_gm_resolution',
            arguments: { operation_id: operationId, resolution: { type: 'adventure', narrative, choices } },
            instruction: promptRef('engine.protocol.028'),
          },
        });
      }
      const endsTurn = startsBattle || endsAdventure || stepEndsTurn;
      if ((!endsTurn && choices.length !== 3) || (endsTurn && choices.length !== 0)) {
        throw new Error('Adventure resolution choices must contain exactly three entries, or zero for battle/end.');
      }

      let turnEntryInput: Record<string, unknown>;
      let engineRuleDelta: unknown;
      if (openingPending) {
        turnEntryInput = openingTurnEntry(save, narrative, choices);
      } else {
        if (!pending) {
          const opening = await state.opening();
          if (opening) throw awaitingPlayer(operationId, opening);
          throw new GmResolutionRejected({
            code: 'GM_CHECK_REQUIRED',
            message: 'The opening is already committed and the adventure is active. This player action has no Engine check or resolution, so its narration cannot be committed.',
            operation_id: operationId,
            pending_kind: null,
            next_step: {
              tool: 'roll_check',
              arguments: { operation_id: operationId, adventure_session_id: save.game.adventure.sessionId, revision },
              instruction: promptRef('engine.protocol.020'),
            },
          });
        }
        if (pending.operation_id !== operationId) {
          throw new GmResolutionRejected({
            code: 'GM_OPERATION_MISMATCH',
            message: 'A different operation has an unfinished Engine turn. This commit cannot consume that turn.',
            operation_id: operationId,
            pending_kind: pending.kind,
            next_step: {
              tool: 'anify_pending_turn_get',
              arguments: {},
              instruction: promptRef('engine.protocol.021'),
            },
          });
        }
        if (prologueStep?.effects.picture
          && !await env.ADVENTURE_MEDIA?.getByName(user.uid).illustration(save.game.adventure.sessionId, operationId)) {
          throw new Error('This step of the prologue needs its illustration first: call anify_generate_adventure_image with this operation_id, then commit again.');
        }
        engineRuleDelta = pending.resolution.ruleDelta;
        turnEntryInput = normalTurnEntry(save, pending.turn_context, narrative, choices);
      }

      const turnEntry = stampTurnEntry(turnEntryInput);
      const entryErrors = turnEntryErrors(turnEntry);
      if (entryErrors.length) throw new Error(`Engine produced an invalid turn entry: ${entryErrors.join('; ')}`);

      let normalizedAdventureEnd: AdventureResolution['adventureEnd'];
      if (endsAdventure) {
        const reason = requiredString(adventureEnd.reason, 'resolution.adventureEnd.reason');
        if (reason !== 'completed' && reason !== 'death') {
          throw new Error('resolution.adventureEnd.reason must be completed or death.');
        }
        normalizedAdventureEnd = {
          reason,
          destinationAreaId: typeof adventureEnd.destinationAreaId === 'string'
            ? adventureEnd.destinationAreaId.trim() || undefined
            : undefined,
          flagsSet: optionalStringArray(adventureEnd.flagsSet, 'resolution.adventureEnd.flagsSet'),
        };
      }

      const authoredFlags = [...storyFlags ?? [], ...normalizedAdventureEnd?.flagsSet ?? []];
      if (authoredFlags.length) {
        refuseOtherTasks(await new KvDataProvider(env.WORLD_DATA).loadWorld(save.game.worldId, save.game.language), save.game, authoredFlags);
      }

      const resolution = {
        ...resolutionInput,
        type: 'adventure',
        ruleDelta: engineRuleDelta,
        narrative,
        choices,
        flags: [...prologueStep?.effects.flags ?? [], ...storyFlags ?? []],
        items,
        questOffers,
        gold,
        battle: startsBattle
          ? { enemyId: requiredString(battle.enemyId, 'resolution.battle.enemyId') }
          : undefined,
        adventureEnd: normalizedAdventureEnd,
        ...(prologueStep ? prologueResolution(prologueStep.effects) : {}),
      } as AdventureResolution;
      const seenRevision = pending ? pending.check_result.revision : await revisionAtStart(user, env, operationId);
      const before = structuredClone(save.game);
      const result = await applyCanonicalGmResolution({
        worldData: env.WORLD_DATA,
        record: save,
        resolution,
      });
      if (!result.success) throw new Error(result.message);

      save.turn_log = [...save.turn_log, turnEntry].slice(-200);
      save.updated_at = new Date().toISOString();
      state.save = save;
      state.pending = null;
      // The GM wrote this narration itself.
      before.narrative.adventureProgress[turnAreaId]!.lastNarrative = narrative;
      return {
        committed: true,
        operation_id: operationId,
        ...(openingPending ? { awaiting_player: AWAITING_PLAYER } : {}),
        next_turn: save.game.adventure ? {
          adventure_session_id: save.game.adventure.sessionId,
          revision: save.game.resumeCheckpoint.revision,
        } : null,
        // A player command since the start or the check changed fields the GM has not read yet.
        ...(seenRevision === revision
          ? { save_note: PARTIAL_SAVE, save: { game: changedFields(before, save.game) } }
          : { save }),
      };
    },
  });
}

async function requireCurrentOrPendingOperationId(
  args: Record<string, unknown>,
  trustedOperationId: string | null,
  user: AuthPayload,
  env: Env,
  pendingKind: PendingTurn['kind'],
  bindings: string[],
): Promise<string> {
  const operations = [args.operation_id, trustedOperationId].filter((id) => typeof id === 'string').map((id) => `op:${id.trim()}`);
  const snapshot = await readUserState(env.USER_STATE, user.uid, [...bindings, ...operations]);
  const resumableOperationId = snapshot.pending?.kind === pendingKind
    ? snapshot.pending.operation_id
    : null;
  const suppliedOperationId = requireOperationId(args, null);
  if (trustedOperationId !== null && suppliedOperationId !== trustedOperationId && suppliedOperationId !== resumableOperationId) {
    const currentOperationId = beginOperationId(trustedOperationId);
    const adventure = snapshot.save?.game.adventure;
    const opening = snapshot.pending ? null
      : await withUserStateStub(env.USER_STATE, user.uid, (stub) => openingOf(stub, currentOperationId));
    if (opening) throw awaitingPlayer(currentOperationId, opening);
    throw new GmResolutionRejected({
      code: 'GM_OPERATION_MISMATCH',
      message: 'operation_id does not match the trusted Shell operation. A previous turn\'s id cannot be reused for this action.',
      operation_id: currentOperationId,
      pending_kind: snapshot.pending?.kind ?? null,
      next_step: snapshot.pending ? {
        tool: 'anify_pending_turn_get', arguments: {},
        instruction: promptRef('engine.protocol.025'),
      } : adventure?.phase === 'active' ? {
        tool: 'roll_check',
        arguments: { operation_id: currentOperationId, adventure_session_id: adventure.sessionId, revision: snapshot.save!.game.resumeCheckpoint.revision },
        instruction: promptRef('engine.protocol.026'),
      } : {
        tool: 'anify_begin_operation', arguments: {},
        instruction: promptRef('engine.protocol.027'),
      },
    });
  }
  return requireOperationId(args, trustedOperationId, resumableOperationId);
}

/** The save revision this operation read when it started or resumed the adventure. */
async function revisionAtStart(user: AuthPayload, env: Env, operationId: string): Promise<number | undefined> {
  const receiptJson = await withUserStateStub(env.USER_STATE, user.uid, (stub) => stub.getReceiptJson(operationId, 'start-adventure'));
  if (receiptJson === null) return undefined;
  const { result_json } = JSON.parse(receiptJson) as { result_json: string };
  return (JSON.parse(result_json) as { save: CanonicalSaveRecord }).save.game.resumeCheckpoint.revision;
}
