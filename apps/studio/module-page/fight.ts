// Fights battles of a world by the rules of Engine, so that its author learns whether an enemy is fair.
import type { WorldMetadata } from '@anify/module-contract'
import { grantExperience } from '../../engine/src/app/actions/grants.ts'
import { numericStandards } from '../../engine/src/balance/numeric-standards.ts'
import { enemyTurn, initBattle, isBattleOver, playerAttack, tickCooldowns } from '../../engine/src/combat-engine.ts'
import { createDefaultSave } from '../../engine/src/types.ts'

const BATTLES = 200
/** An enemy that heals itself may never fall. */
const MAX_ROUNDS = 200

export function fight({ enemies = [], grimoire = [] }: Partial<WorldMetadata>, enemyId: string, level = 1) {
  const enemy = enemies.find(({ id }) => id === enemyId)
  if (!enemy) throw new Error(`There is no enemy ${enemyId}, only ${enemies.map(({ id }) => id).join(', ') || 'an empty list'}`)
  const { max } = numericStandards.ranges.player.level
  if (!Number.isInteger(level) || level < 1 || level > max) throw new Error(`level must be a whole number from 1 to ${max}`)
  const { health, level: enemyLevel, attributes, abilities = [] } = enemy
  if (![health, enemyLevel, attributes?.strength, attributes?.agility].every(Number.isFinite) || health <= 0) throw new Error(`${enemyId} needs a level, a health above 0 and the attributes strength and agility`)

  const save = createDefaultSave('', '', 'en')
  grantExperience({ grimoire }, save, (level - 1) * numericStandards.formulas.levelExpStep)
  const results = Array.from({ length: BATTLES }, () => {
    const battle = initBattle({ ...enemy, abilities }, save, '')
    while (isBattleOver(battle) === 'ongoing' && battle.turn <= MAX_ROUNDS) {
      playerAttack(battle, enemyId, 'en')
      if (isBattleOver(battle) !== 'ongoing') break
      enemyTurn(battle, grimoire, 'en')
      tickCooldowns(battle)
    }
    return { outcome: isBattleOver(battle), rounds: battle.turn, left: battle.playerCombatant.hp / battle.playerCombatant.maxHp }
  })
  const [won, lost] = (['victory', 'defeat'] as const).map((outcome) => results.filter((result) => result.outcome === outcome))
  const mean = (values: number[]) => (values.length ? Math.round((values.reduce((sum, value) => sum + value) / values.length) * 100) / 100 : null)
  return { wins: won.length, losses: lost.length, unfinished: BATTLES - won.length - lost.length, rounds: mean(results.map(({ rounds }) => rounds)), healthLeft: mean(won.map(({ left }) => left)) }
}
