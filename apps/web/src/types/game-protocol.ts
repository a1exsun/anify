export type EngineCommandArgType = 'string' | 'integer' | 'boolean' | 'enum';
export type EngineCommandPermission = 'player' | 'debug' | 'system';
export type EngineCommandStateImpact = 'none' | 'maybe' | 'always';
export type EngineCommandTransport = 'dispatch' | 'meta';

export interface EngineCommandArgSchema {
  name: string;
  type: EngineCommandArgType;
  required: boolean;
  description?: string;
  enumValues?: string[];
}

export interface EngineCommandSchema {
  command: string;
  summary?: string;
  usage: string;
  args: EngineCommandArgSchema[];
  permission?: EngineCommandPermission;
  stateImpact?: EngineCommandStateImpact;
  transport: EngineCommandTransport;
  errorCodes?: string[];
  allowExtraArgs?: boolean;
}

export interface EngineScreenCapability {
  name: string;
  description: string;
  actions: string[];
  helpActions: string[];
  webRoute?: string;
}

export interface EngineCapabilities {
  version: number;
  commandFormat: string;
  metaCommands: string[];
  globalShortcuts: Record<string, string>;
  screens: EngineScreenCapability[];
  commandSchemas: EngineCommandSchema[];
  errorCatalog?: Record<string, string>;
}

export interface QuestOfferPayload {
  id: string;
  name: string;
  description: string;
  category?: 'main' | 'side';
  giver?: string;
  location?: string;
  campaignId?: string;
  objectives?: Array<{ id: string; description: string } | string>;
  rewards?: Array<{ type: string; id?: string; amount: number }>;
  completionConditions: Array<{
    type: string;
    target: string;
    operator?: string;
    value?: number;
    count?: number;
  }>;
}
