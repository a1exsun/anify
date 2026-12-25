// World metadata types — inlined from anify-engine

// ============================================================================
// ENUMS
// ============================================================================

type WorldMetaType = 'campaign' | 'sandbox';
type AreaType = 'town' | 'adventure';
export type CharacterRole = 'guide' | 'companion' | 'merchant' | 'quest-giver' | 'enemy' | 'npc';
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
  scene?: string | null;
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
  backstory?: string;
  location?: string;
  baseFavorability: number;
  greeting?: string;
  attributes: CharacterAttributes;
  quests?: string[];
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
  type: 'kill' | 'collect' | 'talk' | 'explore' | 'custom';
  target?: string;
  count: number;
}

export interface WorldMetaQuestReward {
  type: 'exp' | 'gold' | 'item' | 'equipment' | 'skill';
  id?: string;
  amount: number;
}

type CompletionConditionType = 'item_acquired' | 'stat_condition' | 'adventure_completed' | 'enemy_defeated' | 'flag_set';

export interface CompletionCondition {
  type: CompletionConditionType;
  target: string;
  operator?: '>=' | '<=' | '==' | '>';
  value?: number;
  count?: number;
}

export interface WorldMetaQuest {
  id: string;
  name: string;
  description: string;
  category: 'main' | 'side' | 'daily';
  level: number;
  giver?: string;
  location?: string;
  objectives: WorldMetaQuestObjective[];
  rewards: WorldMetaQuestReward[];
  prerequisites?: string[];
  completionConditions?: CompletionCondition[];
  nextQuest?: string;
}

// ============================================================================
// SCENES (3D Configuration)
// ============================================================================

interface Vector3 {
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
  cameraHeight?: number;
  groundY?: number;
  walls: WallSegment[];
  interactionPoints: SceneInteractionPoint[];
  ambientLight?: number;
  skybox?: string;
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
  | { type: 'stat_compare'; stat: 'hp' | 'maxHp' | 'mp' | 'maxMp' | 'sp' | 'maxSp' | 'level'; operator: '>=' | '<=' | '==' | '>'; value: number }
  | { type: 'flag_required'; flag: string; expected?: boolean }
  | { type: 'target_required' }
  | { type: 'target_alive' }
  | { type: 'cooldown_ready' }
  | { type: 'resource_enough'; resource: 'hp' | 'mp' | 'sp'; amount: number };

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
  | {
    type: 'resource_delta';
    resource: 'hp' | 'mp' | 'sp';
    amount: number;
  }
  | {
    type: 'revive';
    amount: number;
    mode?: 'flat' | 'percent_max';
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

interface CampaignCharacterMeta {
  id?: string;
  name: string;
  summary: string;
  role?: string;
}

interface CampaignTaskMeta {
  id: string;
  title: string;
  objective: string;
  locationAreaId: string;
  completionFlagKey: string;
  prerequisiteTaskIds?: string[];
  gmGuidance?: string;
}

interface CampaignMeta {
  id: string;
  title: string;
  summary: string;
  worldview: string;
  presetStory: string;
  presetCharacters: CampaignCharacterMeta[];
  prerequisiteCampaignIds?: string[];
  order?: number;
  tasks: CampaignTaskMeta[];
}

// ============================================================================
// FULL WORLD METADATA (Loaded State)
// ============================================================================

export interface WorldMetadata {
  // Engine-derived fields returned by the world metadata API.
  defaultAreaId: string;
  characterAffection: Record<string, { level: number; progress: number }>;
  world: WorldMeta;
  areas: Area[];
  characters: WorldMetaCharacter[];
  outfits?: WorldMetaOutfit[];
  equipment: Equipment[];
  items: Item[];
  quests: WorldMetaQuest[];
  scenes: Record<string, SceneConfig>;
  enemies?: Enemy[];
  grimoire?: Ability[];
  campaigns?: CampaignMeta[];
  realms?: Realm[];
  regions?: Region[];
}
