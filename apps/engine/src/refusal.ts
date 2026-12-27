/** Why Engine refused a player's button press. Web words every code, so a new one here does not compile there without its texts. */
export type Refusal =
  | { code: 'alreadyEquipped' | 'notEquipped' | 'notEquippable' | 'notInInventory'; itemId: string }
  | { code: 'levelTooLow'; itemId: string; required: number; level: number }
  | { code: `${'hp' | 'mp' | 'sp'}TooLow`; need: number; have: number }
  | { code: 'notEnoughGold'; need: number; have: number }
  | { code: 'onCooldown'; turns: number }
  | { code: 'notForSale' | 'nothingToClaim' | 'inventoryFull' | 'notInBattle' | 'outsideBattleOnly' | 'targetRequired' | 'targetGone' | 'noTarget'
    | 'conditionNotMet' | 'notUsable' | 'invalidCommand' };
