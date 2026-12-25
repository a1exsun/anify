import type { Screen } from './screens/base.ts';

export type EngineCommandArgType = 'string' | 'integer' | 'boolean' | 'enum';
export type EngineCommandPermission = 'player' | 'debug' | 'system';
export type EngineCommandStateImpact = 'none' | 'maybe' | 'always';
export type EngineCommandTransport = 'dispatch' | 'meta';

export interface EngineCommandArgSchema {
  name: string;
  type: EngineCommandArgType;
  required: boolean;
  description: string;
  enumValues?: string[];
}

export interface EngineCommandSchema {
  command: string;
  summary: string;
  usage: string;
  args: EngineCommandArgSchema[];
  permission: EngineCommandPermission;
  stateImpact: EngineCommandStateImpact;
  transport: EngineCommandTransport;
  errorCodes: string[];
  allowExtraArgs?: boolean;
}

export const ENGINE_ERROR_CATALOG: Record<string, string> = {
  E_INVALID_COMMAND_FORMAT: 'Command must follow "screen.action [args]" format.',
  E_UNKNOWN_SCREEN: 'Screen does not exist in current engine registry.',
  E_UNKNOWN_ACTION: 'Action does not exist for the target screen.',
  E_ARG_REQUIRED: 'Required argument is missing.',
  E_ARG_TYPE: 'Argument type is invalid.',
  E_ARG_ENUM: 'Argument is outside the allowed enum values.',
  E_NO_WORLD_LOADED: 'No world is loaded in current session.',
  E_TARGET_NOT_FOUND: 'Target world/area/item/enemy/quest was not found.',
  E_TARGET_LOCKED: 'Target exists but is currently locked or inaccessible.',
  E_INVALID_STATE: 'Command is valid but current game state does not allow execution.',
  E_NOT_IN_BATTLE: 'Operation requires an active battle.',
  E_NOT_IN_ADVENTURE: 'Operation requires an active adventure session.',
  E_PERMISSION_DENIED: 'Command requires elevated permission.',
  E_RESOURCE_NOT_ENOUGH: 'Player lacks required HP/MP/SP.',
  E_COOLDOWN_ACTIVE: 'Action is currently on cooldown.',
  E_TARGET_INVALID: 'Target exists but is not valid for this action.',
  E_CONDITION_NOT_MET: 'Action conditions are not met for current state.',
};

const DEFAULT_DISPATCH_ERRORS = [
  'E_INVALID_COMMAND_FORMAT',
  'E_UNKNOWN_SCREEN',
  'E_UNKNOWN_ACTION',
  'E_ARG_REQUIRED',
  'E_ARG_TYPE',
  'E_INVALID_STATE',
] as const;

const META_COMMAND_SCHEMAS: EngineCommandSchema[] = [
  {
    command: 'world list',
    summary: 'List available worlds.',
    usage: 'world list',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    transport: 'meta',
    errorCodes: ['E_TARGET_NOT_FOUND'],
  },
  {
    command: 'world load',
    summary: 'Load a world and initialize or resume save state.',
    usage: 'world load <worldId>',
    args: [
      {
        name: 'worldId',
        type: 'string',
        required: true,
        description: 'World identifier returned by world list.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    transport: 'meta',
    errorCodes: ['E_ARG_REQUIRED', 'E_TARGET_NOT_FOUND'],
  },
  {
    command: 'status',
    summary: 'Show current world/save summary.',
    usage: 'status',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    transport: 'meta',
    errorCodes: ['E_NO_WORLD_LOADED'],
  },
  {
    command: 'help',
    summary: 'Show server-side help text.',
    usage: 'help',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    transport: 'meta',
    errorCodes: [],
  },
  {
    command: 'reset',
    summary: 'Clear current save and narrative state.',
    usage: 'reset',
    args: [],
    permission: 'player',
    stateImpact: 'always',
    transport: 'meta',
    errorCodes: [],
  },
];

const DISPATCH_SCHEMA_OVERRIDES: Record<string, Omit<EngineCommandSchema, 'command' | 'transport'>> = {
  'map.worlds': {
    summary: 'Show universe/world/realm/region/location hierarchy.',
    usage: 'map.worlds',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'map.realms': {
    summary: 'List realms in current world.',
    usage: 'map.realms',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'map.regions': {
    summary: 'List regions in a realm (defaults to current realm).',
    usage: 'map.regions [realmId]',
    args: [
      {
        name: 'realmId',
        type: 'string',
        required: false,
        description: 'Realm identifier. If omitted, uses current realm.',
      },
    ],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_TARGET_NOT_FOUND', 'E_TARGET_LOCKED'],
  },
  'map.show': {
    summary: 'Show full map or focused realm/region map.',
    usage: 'map.show [realmId|regionId]',
    args: [
      {
        name: 'realmOrRegionId',
        type: 'string',
        required: false,
        description: 'Realm or region identifier for focused view.',
      },
    ],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_TARGET_NOT_FOUND', 'E_TARGET_LOCKED'],
  },
  'map.info': {
    summary: 'Show details for area/region/realm.',
    usage: 'map.info <areaId|regionId|realmId>',
    args: [
      {
        name: 'id',
        type: 'string',
        required: true,
        description: 'Area, region, or realm identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_TARGET_NOT_FOUND'],
  },
  'explore.show': {
    summary: 'Show the current town shop and adjacent adventure interactions.',
    usage: 'explore.show',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'explore.enter': {
    summary: 'Enter an adjacent unlocked adventure area without starting GM narration.',
    usage: 'explore.enter <areaId>',
    args: [
      {
        name: 'areaId',
        type: 'string',
        required: true,
        description: 'Adjacent adventure area identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_TARGET_NOT_FOUND', 'E_TARGET_LOCKED'],
  },
  'explore.shop': {
    summary: 'Show every canonical world item for sale.',
    usage: 'explore.shop',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_INVALID_STATE'],
  },
  'explore.buy': {
    summary: 'Buy a canonical metadata item from the current town shop.',
    usage: 'explore.buy <itemId> [quantity]',
    args: [
      {
        name: 'itemId',
        type: 'string',
        required: true,
        description: 'Canonical item ID listed in the current town shopItemIds.',
      },
      {
        name: 'quantity',
        type: 'integer',
        required: false,
        description: 'Positive integer quantity (default: 1).',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_ARG_TYPE', 'E_INVALID_STATE', 'E_TARGET_NOT_FOUND'],
  },
  'explore.sell': {
    summary: 'Sell an inventory item at the current town shop.',
    usage: 'explore.sell <itemId> [quantity]',
    args: [
      {
        name: 'itemId',
        type: 'string',
        required: true,
        description: 'Inventory item identifier.',
      },
      {
        name: 'quantity',
        type: 'integer',
        required: false,
        description: 'Positive integer quantity (default: 1).',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_ARG_TYPE', 'E_INVALID_STATE', 'E_TARGET_NOT_FOUND'],
  },
  'character.show': {
    summary: 'Show character stats and equipped items.',
    usage: 'character.show',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'character.equip': {
    summary: 'Equip an item from inventory.',
    usage: 'character.equip <equipmentId>',
    args: [
      {
        name: 'equipmentId',
        type: 'string',
        required: true,
        description: 'Equipment identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_TARGET_NOT_FOUND', 'E_INVALID_STATE'],
  },
  'character.unequip': {
    summary: 'Unequip currently equipped item.',
    usage: 'character.unequip <equipmentId>',
    args: [
      {
        name: 'equipmentId',
        type: 'string',
        required: true,
        description: 'Equipment identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_INVALID_STATE'],
  },
  'inventory.show': {
    summary: 'List inventory entries and quick actions.',
    usage: 'inventory.show',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'inventory.claim': {
    summary: 'Claim pending rewards into available inventory slots.',
    usage: 'inventory.claim',
    args: [],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_INVALID_STATE'],
  },
  'inventory.use': {
    summary: 'Use one consumable item.',
    usage: 'inventory.use <itemId>',
    args: [
      {
        name: 'itemId',
        type: 'string',
        required: true,
        description: 'Consumable item identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [
      ...DEFAULT_DISPATCH_ERRORS,
      'E_ARG_REQUIRED',
      'E_TARGET_NOT_FOUND',
      'E_TARGET_INVALID',
      'E_INVALID_STATE',
      'E_RESOURCE_NOT_ENOUGH',
      'E_CONDITION_NOT_MET',
    ],
  },
  'inventory.drop': {
    summary: 'Drop inventory item(s).',
    usage: 'inventory.drop <itemId> [amount]',
    args: [
      {
        name: 'itemId',
        type: 'string',
        required: true,
        description: 'Inventory item identifier.',
      },
      {
        name: 'amount',
        type: 'integer',
        required: false,
        description: 'Positive integer quantity (default: all).',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_ARG_TYPE', 'E_INVALID_STATE'],
  },
  'quest.active': {
    summary: 'Show active dynamic quests.',
    usage: 'quest.active',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS],
  },
  'quest.info': {
    summary: 'Show detailed dynamic quest information.',
    usage: 'quest.info <questId>',
    args: [
      {
        name: 'questId',
        type: 'string',
        required: true,
        description: 'Dynamic quest identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_ARG_REQUIRED', 'E_TARGET_NOT_FOUND'],
  },
  'quest.offer-accept': {
    summary: 'Accept pending Engine quest offer.',
    usage: 'quest.offer-accept [questId]',
    args: [
      {
        name: 'questId',
        type: 'string',
        required: false,
        description: 'Offer identifier. Optional if only one pending offer exists.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_TARGET_NOT_FOUND', 'E_INVALID_STATE'],
  },
  'quest.offer-reject': {
    summary: 'Reject pending Engine quest offer.',
    usage: 'quest.offer-reject [questId]',
    args: [
      {
        name: 'questId',
        type: 'string',
        required: false,
        description: 'Offer identifier. Optional if only one pending offer exists.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_TARGET_NOT_FOUND', 'E_INVALID_STATE'],
  },
  'quest.offer-shelve': {
    summary: 'Shelve pending Engine quest offer.',
    usage: 'quest.offer-shelve [questId]',
    args: [
      {
        name: 'questId',
        type: 'string',
        required: false,
        description: 'Offer identifier. Optional if only one pending offer exists.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_TARGET_NOT_FOUND', 'E_INVALID_STATE'],
  },
  'battle.show': {
    summary: 'Show current battle HUD and recent logs.',
    usage: 'battle.show',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_NOT_IN_BATTLE'],
  },
  'battle.attack': {
    summary: 'Perform normal attack. Target optional (defaults to first alive enemy).',
    usage: 'battle.attack [targetId]',
    args: [
      {
        name: 'targetId',
        type: 'string',
        required: false,
        description: 'Enemy identifier.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_NOT_IN_BATTLE', 'E_TARGET_NOT_FOUND'],
  },
  'battle.skill': {
    summary: 'Use active skill by id or displayed index.',
    usage: 'battle.skill <skillId|number> [targetId]',
    args: [
      {
        name: 'skillRef',
        type: 'string',
        required: true,
        description: 'Skill id or 1-based index from battle.show.',
      },
      {
        name: 'targetId',
        type: 'string',
        required: false,
        description: 'Enemy identifier when skill requires single target.',
      },
    ],
    permission: 'player',
    stateImpact: 'maybe',
    errorCodes: [
      ...DEFAULT_DISPATCH_ERRORS,
      'E_ARG_REQUIRED',
      'E_NOT_IN_BATTLE',
      'E_TARGET_NOT_FOUND',
      'E_TARGET_INVALID',
      'E_INVALID_STATE',
      'E_RESOURCE_NOT_ENOUGH',
      'E_COOLDOWN_ACTIVE',
      'E_CONDITION_NOT_MET',
    ],
  },
  'battle.item': {
    summary: 'Use a consumable item in battle (consumes your turn).',
    usage: 'battle.item <itemId> [targetId]',
    args: [
      {
        name: 'itemId',
        type: 'string',
        required: true,
        description: 'Consumable item identifier in inventory.',
      },
      {
        name: 'targetId',
        type: 'string',
        required: false,
        description: 'Selected enemy/NPC identifier in the battle panel.',
      },
    ],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [
      ...DEFAULT_DISPATCH_ERRORS,
      'E_ARG_REQUIRED',
      'E_NOT_IN_BATTLE',
      'E_TARGET_NOT_FOUND',
      'E_TARGET_INVALID',
      'E_INVALID_STATE',
      'E_RESOURCE_NOT_ENOUGH',
      'E_CONDITION_NOT_MET',
    ],
  },
  'battle.flee': {
    summary: 'Attempt to flee from current battle.',
    usage: 'battle.flee',
    args: [],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_NOT_IN_BATTLE'],
  },
  'adventure.show': {
    summary: 'Show current adventure log and choices.',
    usage: 'adventure.show',
    args: [],
    permission: 'player',
    stateImpact: 'none',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_NOT_IN_ADVENTURE'],
  },
  'adventure.return': {
    summary: 'Consume one Return Scroll and return to the adventure origin town.',
    usage: 'adventure.return',
    args: [],
    permission: 'player',
    stateImpact: 'always',
    errorCodes: [...DEFAULT_DISPATCH_ERRORS, 'E_NOT_IN_ADVENTURE'],
  },
};

export function buildEngineCommandSchemas(screens: Screen[]): EngineCommandSchema[] {
  const dispatchSchemas: EngineCommandSchema[] = [];

  for (const screen of screens) {
    for (const action of screen.actions) {
      const command = `${screen.name}.${action}`;
      const override: Omit<EngineCommandSchema, 'command' | 'transport'> = DISPATCH_SCHEMA_OVERRIDES[command] ?? {
        summary: `${screen.description} (${action})`,
        usage: `${screen.name}.${action}`,
        args: [],
        permission: 'player',
        stateImpact: 'maybe',
        errorCodes: [...DEFAULT_DISPATCH_ERRORS],
      };
      dispatchSchemas.push({
        command,
        summary: override.summary,
        usage: override.usage,
        args: [...override.args],
        permission: override.permission,
        stateImpact: override.stateImpact,
        transport: 'dispatch',
        errorCodes: [...override.errorCodes],
        allowExtraArgs: override.allowExtraArgs,
      });
    }
  }

  return [...META_COMMAND_SCHEMAS, ...dispatchSchemas].sort((a, b) => a.command.localeCompare(b.command));
}
