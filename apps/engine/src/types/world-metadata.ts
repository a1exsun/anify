// src/types/world-metadata.ts

/**
 * World Metadata Types
 * 定义世界元数据 JSON 的 TypeScript 类型
 *
 * Note: Types prefixed with "WorldMeta" to avoid conflicts with existing
 * types in location.ts, quest.ts, and interaction.ts
 */

// ============================================================================
// ENUMS
// ============================================================================

export type WorldMetaType = 'campaign' | 'sandbox';
export type AreaType = 'town' | 'adventure';
export type CharacterRole = 'guide' | 'companion' | 'merchant' | 'quest-giver' | 'enemy' | 'npc';
export type ItemType = 'weapon' | 'armor' | 'accessory' | 'helm' | 'boots' | 'gloves' | 'consumable' | 'material' | 'quest' | 'other';
export type ItemRarity = 'common' | 'uncommon' | 'rare' | 'epic' | 'legendary';

// ============================================================================
// WORLD
// ============================================================================

/**
 * Campaign 0: the fixed first adventure every new save starts in.
 * The origin town only leads into Campaign 0; Return Scrolls and deaths land there.
 */
export interface CampaignZero {
  originAreaId: string;
  areaId: string;
  /** Pre-authored first scene that Engine commits when Campaign 0 starts. */
  opening: {
    narrative: string;
    choices: string[];
  };
}

export interface WorldMeta {
  id: string;
  name: string;
  description: string;
  version: string;
  type: WorldMetaType;
  coverImage?: string;
  available: boolean;
  defaultCharacter?: string;
  initialPartyCharacterIds?: string[];
  campaignZero?: CampaignZero;
  createdAt?: string;
  updatedAt?: string;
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
  scene?: string | null;           // scene ID reference
  /** Explicit purchasable item IDs for this town; omitted or empty means no stock. */
  shopItemIds?: string[];
  connectedAreas: string[]; // area ID references
  unlocked: boolean;
  realmId?: string;         // realm ID reference (for three-tier map)
  regionId?: string;        // region ID reference (for three-tier map)
  encounterEnemyIds?: string[];
}

export interface AreasFile {
  areas: Area[];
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

export interface RealmsFile {
  realms: Realm[];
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

export interface RegionsFile {
  regions: Region[];
}

// ============================================================================
// CHARACTER
// ============================================================================

export interface CharacterAttributes {
  perception: number;
  agility: number;
  strength: number;
  intelligence: number;
  charisma: number;
  [key: string]: number;    // 允许扩展属性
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
  backstory?: string;
  location?: string;        // area ID reference
  baseFavorability: number;
  greeting?: string;
  attributes: CharacterAttributes;
  quests?: string[];        // quest ID references
}

export interface CharactersFile {
  characters: WorldMetaCharacter[];
}

// ============================================================================
// OUTFITS
// ============================================================================

export type OutfitRarity = 'common' | 'rare' | 'epic' | 'legendary';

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

export interface OutfitsFile {
  outfits: WorldMetaOutfit[];
}

// ============================================================================
// EQUIPMENT & ITEMS
// ============================================================================

export interface ItemStat {
  name: string;
  value: number;
}

export interface Equipment {
  id: string;
  name: string;
  type: ItemType;
  rarity: ItemRarity;
  icon: string;
  level: number;
  stats: ItemStat[];
  description: string;
}

export interface StarterKit {
  enabled: boolean;
  grants: Array<{
    itemId: string;
    quantity: number;
  }>;
}

export interface EquipmentFile {
  starterKit: StarterKit;
  equipment: Equipment[];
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
  price?: number;
  useAction?: ActionRule;
}

export interface ItemsFile {
  items: Item[];
}

// ============================================================================
// QUESTS
// ============================================================================

export interface WorldMetaQuestObjective {
  id: string;
  description: string;
  type: 'kill' | 'collect' | 'talk' | 'explore' | 'custom';
  target?: string;
  count: number;
}

export interface WorldMetaQuestReward {
  type: 'exp' | 'gold' | 'item' | 'equipment' | 'skill';
  id?: string;
  amount: number;
}

export type CompletionConditionType = 'item_acquired' | 'stat_condition' | 'adventure_completed' | 'enemy_defeated' | 'flag_set';

export interface CompletionCondition {
  type: CompletionConditionType;
  target: string;           // item ID or stat field name (e.g. "level", "hp")
  operator?: '>=' | '<=' | '==' | '>';  // stat_condition only, defaults to '>='
  value?: number;           // stat_condition only
  count?: number;           // item_acquired or enemy_defeated, defaults to 1
}

export interface WorldMetaQuest {
  id: string;
  name: string;
  description: string;
  category: 'main' | 'side' | 'daily';
  level: number;
  giver?: string;           // character ID
  location?: string;        // area ID
  objectives: WorldMetaQuestObjective[];
  rewards: WorldMetaQuestReward[];
  prerequisites?: string[]; // quest IDs
  completionConditions?: CompletionCondition[];  // programmable completion criteria
  nextQuest?: string;       // quest chain hint
}

export interface QuestsFile {
  quests: WorldMetaQuest[];
}

// ============================================================================
// SCENES (3D Configuration)
// ============================================================================

export interface Vector3 {
  x: number;
  y: number;
  z: number;
}

export interface SceneInteractionPoint {
  id: string;
  name: string;
  position: Vector3;
  radius: number;
  svgIcon: 'door' | 'map' | 'treasure' | 'adventure';
  action:
    | { type: 'panel'; panel: 'shop' }
    | { type: 'scene-switch'; target?: string };
}

export interface WallSegment {
  start: Vector3;
  end: Vector3;
  height: number;
}

export interface SceneConfig {
  id: string;
  name: string;
  description?: string;
  splatUrl: string;
  spawnPosition: Vector3;
  spawnRotation?: number;
  spawnPitch?: number;
  floorY: number;
  cameraHeight?: number;  // Camera eye height, defaults to floorY + 0.88
  groundY?: number;       // Ground plane for interaction points, defaults to floorY
  walls: WallSegment[];
  interactionPoints: SceneInteractionPoint[];
  ambientLight?: number;
  skybox?: string;
}

// ============================================================================
// ABILITIES (Grimoire — unified skill definitions for players and enemies)
// ============================================================================

export type AbilityType = 'active' | 'passive' | 'ultimate';
export type AbilityElement = 'fire' | 'water' | 'wind' | 'earth' | 'light' | 'dark' | 'neutral';
export type DamageType = 'physical' | 'magical';
export type ActionTargetType = 'self' | 'enemy_single' | 'enemy_all' | 'none';

export type ActionCondition =
  | { type: 'in_battle' }
  | { type: 'in_field' }
  | { type: 'stat_compare'; stat: 'hp' | 'maxHp' | 'mp' | 'maxMp' | 'sp' | 'maxSp' | 'level'; operator: '>=' | '<=' | '==' | '>'; value: number }
  | { type: 'flag_required'; flag: string; expected?: boolean }
  | { type: 'target_required' }
  | { type: 'target_alive' }
  | { type: 'cooldown_ready' }
  | { type: 'resource_enough'; resource: 'hp' | 'mp' | 'sp'; amount: number };

export type ActionEffect =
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
  | {
    type: 'resource_delta';
    resource: 'hp' | 'mp' | 'sp';
    amount: number;
  }
  | {
    type: 'set_flag';
    flag: string;
    value: boolean;
  };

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

  // Player learning (only meaningful when playerLearnable=true)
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

export interface EnemiesFile {
  enemies: Enemy[];
}

// ============================================================================
// WORLD INDEX
// ============================================================================

export type WorldSummary = Pick<WorldMeta, 'id' | 'name' | 'description' | 'type' | 'coverImage' | 'available'>;

// ============================================================================
// FULL WORLD METADATA (Loaded State)
// ============================================================================

export interface WorldMetadata {
  world: WorldMeta;
  areas: Area[];
  characters: WorldMetaCharacter[];
  outfits?: WorldMetaOutfit[];
  starterKit?: StarterKit;
  equipment: Equipment[];
  items: Item[];
  quests: WorldMetaQuest[];
  scenes: Record<string, SceneConfig>;
  enemies?: Enemy[];
  grimoire?: Ability[];
  campaigns?: import('../campaign-types.ts').CampaignMeta[];
  realms?: Realm[];
  regions?: Region[];
}
