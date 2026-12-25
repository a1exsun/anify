import { inventoryQuantity } from '../app/actions/inventory.ts';
// src/screens/quest.ts — Quest log: view active quests, complete them (dynamic quest system)

import { ScreenFSM } from './base.ts';
import type { ActionResult, GameContext } from '../interfaces.ts';
import { isQuestCompletable, evaluateCondition, findDynamicQuest } from '../quest-engine.ts';
import { acceptQuestOffer } from '../app/quest/acceptQuestOffer.ts';
import type { QuestOfferPayload } from '../types.ts';

class QuestScreenFSM extends ScreenFSM {
  readonly name = 'quest';
  readonly description = 'Quest journal: view active quests, complete them';
  readonly actions = [
    'active',
    'info',
    'offer-accept',
    'offer-reject',
    'offer-shelve',
  ];
  readonly webRoute = "TasksPanel — openPanel('tasks') / /quest";

  protected readonly actionMap: Record<string, string> = {
    active: 'handleActive',
    info: 'handleInfo',
    'offer-accept': 'handleOfferAccept',
    'offer-reject': 'handleOfferReject',
    'offer-shelve': 'handleOfferShelve',
  };

  handleActive(ctx: GameContext): ActionResult {
    return showActive(ctx);
  }

  handleInfo(ctx: GameContext, args: string[]): ActionResult {
    return questInfo(ctx, args[0]);
  }

  handleOfferAccept(ctx: GameContext, args: string[]): ActionResult {
    return acceptPendingOffer(ctx, args[0]);
  }

  handleOfferReject(ctx: GameContext, args: string[]): ActionResult {
    return rejectPendingOffer(ctx, args[0]);
  }

  handleOfferShelve(ctx: GameContext, args: string[]): ActionResult {
    return shelvePendingOffer(ctx, args[0]);
  }
}

export const questScreen = new QuestScreenFSM();

function getPendingOffers(ctx: GameContext): QuestOfferPayload[] {
  if (!Array.isArray(ctx.save.pendingQuestOffers)) {
    ctx.save.pendingQuestOffers = [];
  }
  return ctx.save.pendingQuestOffers;
}

function resolveOfferTarget(
  ctx: GameContext,
  questId: string | undefined,
  usage: string,
): { offer?: QuestOfferPayload; error?: ActionResult } {
  const pending = getPendingOffers(ctx);
  if (pending.length === 0) {
    return {
      error: { success: false, message: 'No pending quest offers.', stateChanged: false },
    };
  }

  if (!questId) {
    if (pending.length === 1) {
      return { offer: pending[0] };
    }
    const ids = pending.map((offer) => offer.id).join(', ');
    return {
      error: { success: false, message: `${usage}\nPending offers: ${ids}`, stateChanged: false },
    };
  }

  const offer = pending.find((entry) => entry.id === questId);
  if (!offer) {
    const ids = pending.map((entry) => entry.id).join(', ');
    return {
      error: { success: false, message: `Quest offer "${questId}" not found. Pending: ${ids}`, stateChanged: false },
    };
  }

  return { offer };
}

function removePendingOffer(ctx: GameContext, offerId: string): void {
  const pending = getPendingOffers(ctx);
  ctx.save.pendingQuestOffers = pending.filter((entry) => entry.id !== offerId);
}

function acceptPendingOffer(ctx: GameContext, questId: string | undefined): ActionResult {
  const target = resolveOfferTarget(ctx, questId, 'Usage: quest.offer-accept <questId>');
  if (target.error) return target.error;

  const offer = target.offer!;
  const accepted = acceptQuestOffer({
    save: ctx.save,
    offer,
  });
  removePendingOffer(ctx, offer.id);
  return {
    success: true,
    message: `${accepted.message}\nPending quest offer removed: ${offer.id}`,
    stateChanged: true,
  };
}

function rejectPendingOffer(ctx: GameContext, questId: string | undefined): ActionResult {
  const target = resolveOfferTarget(ctx, questId, 'Usage: quest.offer-reject <questId>');
  if (target.error) return target.error;

  const offer = target.offer!;
  removePendingOffer(ctx, offer.id);
  ctx.save.flags[`quest-offer-rejected:${offer.id}`] = true;

  return {
    success: true,
    message: `Quest offer rejected: ${offer.name} (${offer.id})`,
    stateChanged: true,
  };
}

function shelvePendingOffer(ctx: GameContext, questId: string | undefined): ActionResult {
  const target = resolveOfferTarget(ctx, questId, 'Usage: quest.offer-shelve <questId>');
  if (target.error) return target.error;

  const offer = target.offer!;
  ctx.save.flags[`quest-offer-shelved:${offer.id}`] = true;

  return {
    success: true,
    message: `Quest offer shelved: ${offer.name} (${offer.id})`,
    stateChanged: true,
  };
}

function showActive(ctx: GameContext): ActionResult {
  const { save } = ctx;
  const dq = save.dynamicQuests;
  const active = [...new Set([...save.quests.activeQuests, ...dq.activeQuestIds])];
  const pending = getPendingOffers(ctx);

  if (active.length === 0 && pending.length === 0) {
    return { success: true, message: 'No active quests. Talk to NPCs to discover quests.', stateChanged: false };
  }

  const lines: string[] = [];
  if (pending.length > 0) {
    lines.push('=== Pending Quest Offers ===', '');
    for (const offer of pending) {
      const shelved = save.flags[`quest-offer-shelved:${offer.id}`] === true ? ' [SHELVED]' : '';
      lines.push(`  ${offer.id}: ${offer.name} [${offer.category}]${shelved}`);
      lines.push(`    ${offer.description}`);
      for (const objective of offer.objectives ?? []) {
        lines.push(`    - ${typeof objective === 'string' ? objective : objective.description}`);
      }
      lines.push(`    Actions: accept, reject, or shelve this offer.`);
    }
  }

  if (active.length > 0) {
    if (lines.length > 0) lines.push('');
    lines.push('=== Active Quests ===', '');
    for (const qId of active) {
      const quest = findDynamicQuest(dq, qId) ?? ctx.world.quests.find((entry) => entry.id === qId);
      if (!quest) {
        lines.push(`  ${qId} (data missing)`);
        continue;
      }
      const enemyDefeats = (findDynamicQuest(dq, qId) ? dq : save.quests).enemyDefeats?.[qId];
      const completable = isQuestCompletable(quest, save.player, save.inventory, save.narrative, save.flags, enemyDefeats);
      const tag = completable ? ' [COMPLETABLE]' : '';
      lines.push(`  ${quest.id}: ${quest.name} [${quest.category}]${tag}`);
      lines.push(`    ${quest.description}`);
      if (quest.objectives.length > 0) {
        for (const obj of quest.objectives) {
          lines.push(`    - ${obj.description}`);
        }
      }
      if (!completable && quest.completionConditions && quest.completionConditions.length > 0) {
        lines.push('    Conditions:');
        for (const c of quest.completionConditions) {
          const met = evaluateCondition(c, save.player, save.inventory, save.narrative, save.flags, enemyDefeats);
          const icon = met ? '✓' : '○';
          let label: string;
          switch (c.type) {
            case 'flag_set':
              label = `flag: ${c.target}`;
              break;
            case 'item_acquired': {
              const have = inventoryQuantity(save.inventory, c.target);
              const need = c.count ?? 1;
              label = `${c.target} (${have}/${need})`;
              break;
            }
            case 'enemy_defeated':
              label = `defeat: ${c.target} (${enemyDefeats?.[c.target] ?? 0}/${c.count ?? 1})`;
              break;
            case 'adventure_completed':
              label = `complete: ${c.target}`;
              break;
            default:
              label = `${c.type}: ${c.target}`;
          }
          lines.push(`      ${icon} ${label}`);
        }
      }
    }
  }

  return { success: true, message: lines.join('\n'), stateChanged: false };
}

function questInfo(ctx: GameContext, questId: string | undefined): ActionResult {
  if (!questId) {
    return { success: false, message: 'Usage: quest.info <questId>', stateChanged: false };
  }

  const { save } = ctx;
  const dq = save.dynamicQuests;
  const quest = findDynamicQuest(dq, questId) ?? ctx.world.quests.find((entry) => entry.id === questId);
  if (!quest) {
    return { success: false, message: `Quest "${questId}" not found.`, stateChanged: false };
  }

  const status = (dq.completedQuestIds.includes(questId) || save.quests.completedQuests.includes(questId))
    ? 'COMPLETED'
    : (dq.activeQuestIds.includes(questId) || save.quests.activeQuests.includes(questId))
      ? 'ACTIVE'
      : 'PENDING';

  const lines = [
    `=== ${quest.name} [${status}] ===`,
    `Category: ${quest.category}`,
    quest.description,
  ];

  if (quest.giver) {
    lines.push(`Giver: ${quest.giver}`);
  }
  if (quest.location) {
    lines.push(`Location: ${quest.location}`);
  }

  if (quest.objectives.length > 0) {
    lines.push('', 'Objectives:');
    for (const obj of quest.objectives) {
      lines.push(`  - ${obj.description}`);
    }
  }

  if (quest.rewards.length > 0) {
    lines.push('', 'Rewards:');
    for (const r of quest.rewards) {
      lines.push(`  ${r.amount} ${r.type}${r.id ? ` (${r.id})` : ''}`);
    }
  }

  if (quest.completionConditions?.length) {
    lines.push('', 'Completion Conditions:');
    for (const c of quest.completionConditions) {
      lines.push(`  ${c.type}: ${c.target}${c.operator ? ` ${c.operator} ${c.value}` : ''}${c.count ? ` x${c.count}` : ''}`);
    }
  }

  return { success: true, message: lines.join('\n'), stateChanged: false };
}
