// World metadata types, kept apart from apps/engine so that Web does not depend on it

// ============================================================================
// ENUMS
// ============================================================================

type WorldMetaType = 'campaign' | 'sandbox';
type AreaType = 'town' | 'adventure';
type CharacterRole = 'guide' | 'companion' | 'merchant' | 'quest-giver' | 'enemy' | 'npc';
type ItemType = 'weapon' | 'armor' | 'accessory' | 'helm' | 'boots' | 'gloves' | 'consumable' | 'material' | 'quest' | 'other';
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

// ============================================================================
// WORLD
// ============================================================================

interface WorldMeta {
  id: string;
  name: string;
  description: string;
  version: string;
  type: WorldMetaType;
  coverImage?: string;
  available: boolean;
  defaultCharacter?: string;
  initialPartyCharacterIds?: string[];
}

// ============================================================================
// AREA
// ============================================================================

export interface Area {
  id: string;
  name: string;
  type: AreaType;
  mapX: number;
  mapY: number;
  icon: string;
  dangerLevel: number;
  levelRange?: string;
  backgroundUrl?: string | null;
  /** Explicit purchasable item IDs for this town; omitted or empty means no stock. */
  shopItemIds?: string[];
  connectedAreas: string[];
  unlocked: boolean;
  realmId?: string;
  regionId?: string;
}

// ============================================================================
// REALMS (Three-Tier Map System)
// ============================================================================

export interface Realm {
  id: string;
  name: string;
  description: string;
  icon: string;
  fogState?: 'hidden' | 'partial' | 'clear';
  accessible: boolean;
  defaultAreaId: string | null;
  connectedRealms: string[];
  requirements: string[];
  mapX: number;
  mapY: number;
}

export interface Region {
  id: string;
  name: string;
  realmId: string;
  description?: string;
  fogState?: 'hidden' | 'partial' | 'clear';
  unlocked: boolean;
  requirements: string[];
  defaultAreaId: string | null;
  mapX: number;
  mapY: number;
}

// ============================================================================
// CHARACTER
// ============================================================================

interface CharacterAttributes {
  perception: number;
  agility: number;
  strength: number;
  intelligence: number;
  charisma: number;
  [key: string]: number;
}

export interface WorldMetaCharacter {
  id: string;
  codexPluginId?: string;
  name: string;
  title?: string;
  description: string;
  portrait?: string;
  live2d?: string;
  role: CharacterRole;
  personality?: string;
  location?: string;
  baseFavorability: number;
  greeting?: string;
  attributes: CharacterAttributes;
}

// ============================================================================
// OUTFITS
// ============================================================================

type OutfitRarity = 'common' | 'rare' | 'epic' | 'legendary';

export interface WorldMetaOutfit {
  id: string;
  characterId?: string;
  name: string;
  description: string;
  thumbnail: string;
  portrait?: string;
  live2d?: string;
  rarity: OutfitRarity;
}

// ============================================================================
// EQUIPMENT & ITEMS
// ============================================================================

interface ItemStat {
  name: string;
  value: number;
}

interface Equipment {
  id: string;
  name: string;
  type: ItemType;
  rarity: ItemRarity;
  icon: string;
  level: number;
  stats: ItemStat[];
  description: string;
}

export interface Item {
  id: string;
  name: string;
  type: ItemType;
  rarity: ItemRarity;
  icon: string;
  description: string;
  stackable: boolean;
  maxStack: number;
  price: number;
  useAction?: ActionRule;
}

// ============================================================================
// QUESTS
// ============================================================================

interface WorldMetaQuestObjective {
  id: string;
  description: string;
}

export interface WorldMetaQuestReward {
  type: 'exp' | 'gold' | 'item' | 'equipment' | 'skill';
  id?: string;
  amount: number;
}

interface WorldMetaQuest {
  id: string;
  name: string;
  description: string;
  category: 'main' | 'side' | 'daily';
  objectives: WorldMetaQuestObjective[];
  rewards: WorldMetaQuestReward[];
}

// ============================================================================
// ABILITIES (Grimoire)
// ============================================================================

type AbilityType = 'active' | 'passive' | 'ultimate';
type AbilityElement = 'fire' | 'water' | 'wind' | 'earth' | 'light' | 'dark' | 'neutral';
type DamageType = 'physical' | 'magical';
export type ActionTargetType = 'self' | 'enemy_single' | 'enemy_all' | 'none';

type ActionCondition =
  | { type: 'in_battle' }
  | { type: 'in_field' }
  | { type: 'stat_compare' }
  | { type: 'flag_required' }
  | { type: 'target_required' }
  | { type: 'target_alive' }
  | { type: 'cooldown_ready' }
  | { type: 'resource_enough' };

type ActionEffect =
  | {
    type: 'damage';
    amount: number;
    damageType: DamageType;
    includeAttackScaling?: boolean;
  }
  | {
    type: 'heal';
    amount: number;
    resource?: 'hp' | 'mp' | 'sp';
  }
  | { type: 'resource_delta' }
  | { type: 'set_flag' };

export interface ActionRule {
  target: ActionTargetType;
  conditions: ActionCondition[];
  effects: ActionEffect[];
  cooldownTurns?: number;
}

export interface Ability {
  id: string;
  name: string;
  description: string;
  icon: string;
  type: AbilityType;
  element: AbilityElement;
  playerLearnable: boolean;
  action?: ActionRule;
  learnLevel?: number;
  maxLevel?: number;
}

// ============================================================================
// ENEMIES
// ============================================================================

export interface Enemy {
  id: string;
  name: string;
  description: string;
  portrait?: string;
  level: number;
  health: number;
  attributes: CharacterAttributes;
  abilities: string[];
  drops: { itemId: string; chance: number }[];
  experience: number;
  gold: number;
}

// ============================================================================
// WORLD INDEX
// ============================================================================

export type WorldSummary = Pick<WorldMeta, 'id' | 'name' | 'description' | 'type' | 'coverImage' | 'available'>;

// ============================================================================
// CAMPAIGNS (from campaign-types.ts)
// ============================================================================




// ============================================================================
// FULL WORLD METADATA (Loaded State)
// ============================================================================

export interface WorldMetadata {
  // Engine-derived fields returned by the world metadata API.
  /** The world every player starts in. */
  isHome: boolean;
  defaultAreaId: string;
  characterAffection: Record<string, { level: number; progress: number }>;
  world: WorldMeta;
  areas: Area[];
  characters: WorldMetaCharacter[];
  outfits?: WorldMetaOutfit[];
  equipment: Equipment[];
  items: Item[];
  quests: WorldMetaQuest[];
  enemies?: Enemy[];
  grimoire?: Ability[];
  realms?: Realm[];
  regions?: Region[];
}
