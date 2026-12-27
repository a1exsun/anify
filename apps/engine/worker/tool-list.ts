import { promptRef } from './prompt-runtime.ts';
import { adventureMediaTools } from './adventure-media.ts';
import { type ToolResult, QUEST_ID_PATTERN } from './tool-args.ts';
import { ACTION_KINDS } from './gm-turns.ts';
import { MAX_MEMORY_LENGTH, MAX_MEMORY_SOURCE_LENGTH } from './save-tools.ts';

// Codex runs a tool without asking the player only when these hints allow it.
/** The handler writes nothing at all, not even a receipt. */
const READ_ONLY = { readOnlyHint: true };

/** The handler records something for the player's own turn, but changes and removes nothing they have. */
const ONLY_ADDS = { destructiveHint: false, openWorldHint: false };

export function listTools(homeWorldId: string): ToolResult {
  return {
    tools: [
      { name: 'anify_prompt_get', description: promptRef('engine.prompts.tool'), inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50 } }, required: ['ids'], additionalProperties: false }, annotations: READ_ONLY },
      {
        name: 'anify_auth_status',
        description: promptRef('engine.protocol.004'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_begin_operation',
        description: promptRef('engine.protocol.005'),
        inputSchema: emptySchema(),
        annotations: ONLY_ADDS,
      },
      {
        name: 'anify_pending_turn_get',
        description: promptRef('engine.protocol.006'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_save_initialize',
        description: promptRef('engine.protocol.007'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            name: { type: 'string' },
            profession: { type: 'string' },
            gender: { type: 'string' },
            other: { type: 'string' },
            world_id: { const: homeWorldId, type: 'string' },
            language: { enum: ['zh', 'en'], type: 'string' },
            force: { type: 'boolean' },
          },
          required: ['operation_id', 'name', 'profession', 'gender'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_save_get',
        description: promptRef('engine.protocol.008'),
        inputSchema: emptySchema(),
        annotations: READ_ONLY,
      },
      {
        name: 'anify_start_adventure',
        description: promptRef('engine.protocol.009'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            session_intent: { enum: ['new', 'resume'], type: 'string' },
            area_id: { type: 'string' },
            gm_thread_id: { type: 'string' },
          },
          required: ['operation_id', 'session_intent'],
          oneOf: [
            {
              properties: { session_intent: { const: 'new' } },
              required: ['area_id'],
            },
            {
              properties: { session_intent: { const: 'resume' } },
              not: {
                anyOf: [
                  { required: ['area_id'] },
                  { required: ['gm_thread_id'] },
                ],
              },
            },
          ],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_get_context',
        description: promptRef('engine.protocol.010'),
        inputSchema: {
          type: 'object',
          properties: {
            world_id: { type: 'string' },
            area_id: { type: 'string' },
            language: { enum: ['zh', 'en'], type: 'string' },
            catalog_query: { type: 'string', minLength: 1, maxLength: 120 },
            campaign_id: { type: 'string', minLength: 1 },
          },
          additionalProperties: false,
        },
        annotations: READ_ONLY,
      },
      ...adventureMediaTools,
      {
        name: 'roll_check',
        description: promptRef('engine.protocol.011'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string', description: promptRef('engine.protocol.012') },
            adventure_session_id: { type: 'string', minLength: 1 },
            revision: { type: 'integer', minimum: 0 },
            action: { type: 'string' },
            action_kind: { type: 'string', enum: ACTION_KINDS, description: promptRef('engine.protocol.029') },
            actor: { type: 'string' },
            ability: { type: 'string' },
            advantage: { enum: ['normal', 'advantage', 'disadvantage'], type: 'string' },
            dc: { maximum: 40, minimum: 1, type: 'integer' },
            modifier: { maximum: 20, minimum: -20, type: 'integer' },
            secret: { type: 'boolean' },
            stakes: { type: 'string' },
          },
          required: ['adventure_session_id', 'revision', 'dc', 'action', 'action_kind', 'ability', 'stakes'],
          additionalProperties: false,
        },
        annotations: ONLY_ADDS,
      },
      {
        name: 'anify_apply_gm_resolution',
        description:
          promptRef('engine.protocol.013'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            resolution: {
              type: 'object',
              description: promptRef('engine.protocol.014'),
              properties: {
                type: { const: 'adventure', type: 'string' },
                narrative: { type: 'string' },
                choices: { type: 'array', items: { type: 'string' } },
                flags: {
                  type: 'array',
                  items: { type: 'string', minLength: 1 },
                  uniqueItems: true,
                },
                items: {
                  description:
                    promptRef('engine.protocol.015'),
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      itemId: { type: 'string', minLength: 1 },
                      quantity: { type: 'integer', minimum: 1 },
                      name: { type: 'string', minLength: 1 },
                      description: { type: 'string', minLength: 1 },
                      icon: { type: 'string', minLength: 1 },
                    },
                    required: ['itemId', 'quantity'],
                    additionalProperties: false,
                  },
                },
                questOffers: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      id: { type: 'string', pattern: QUEST_ID_PATTERN.source },
                      name: { type: 'string', minLength: 1 },
                      description: { type: 'string', minLength: 1 },
                      category: { type: 'string', enum: ['main', 'side'] },
                      giver: { type: 'string', minLength: 1 },
                      location: { type: 'string', minLength: 1 },
                      campaignId: { type: 'string', minLength: 1 },
                      objectives: {
                        type: 'array',
                        items: {
                          oneOf: [
                            { type: 'string', minLength: 1 },
                            {
                              type: 'object',
                              properties: {
                                id: { type: 'string', minLength: 1 },
                                description: { type: 'string', minLength: 1 },
                              },
                              required: ['id', 'description'],
                              additionalProperties: false,
                            },
                          ],
                        },
                      },
                      rewards: {
                        type: 'array',
                        items: {
                          type: 'object',
                          properties: {
                            type: {
                              type: 'string',
                              enum: ['exp', 'gold', 'item', 'equipment', 'skill'],
                            },
                            id: { type: 'string', minLength: 1 },
                            amount: { type: 'integer', minimum: 1 },
                          },
                          required: ['type', 'amount'],
                          additionalProperties: false,
                        },
                      },
                      completionConditions: {
                        type: 'array',
                        minItems: 1,
                        items: {
                          type: 'object',
                          properties: {
                            type: {
                              type: 'string',
                              enum: [
                                'item_acquired',
                                'stat_condition',
                                'adventure_completed',
                                'enemy_defeated',
                                'flag_set',
                              ],
                            },
                            target: { type: 'string', minLength: 1 },
                            operator: { type: 'string', enum: ['>=', '<=', '==', '>'] },
                            value: { type: 'number' },
                            count: { type: 'integer', minimum: 1 },
                          },
                          required: ['type', 'target'],
                          additionalProperties: false,
                        },
                      },
                    },
                    required: ['id', 'name', 'description', 'completionConditions'],
                    additionalProperties: false,
                  },
                },
                relationChanges: { type: 'array', items: { type: 'object' } },
                battle: {
                  type: 'object',
                  properties: {
                    enemyId: { type: 'string', minLength: 1 },
                  },
                  required: ['enemyId'],
                  additionalProperties: false,
                },
                adventureEnd: {
                  type: 'object',
                  properties: {
                    reason: {
                      type: 'string',
                      enum: ['completed', 'death'],
                    },
                    destinationAreaId: { type: 'string', minLength: 1 },
                    flagsSet: {
                      type: 'array',
                      items: { type: 'string', minLength: 1 },
                      uniqueItems: true,
                    },
                  },
                  required: ['reason'],
                  additionalProperties: false,
                },
                gold: { type: 'integer', minimum: 1, maximum: 999999 },
              },
              required: ['type', 'narrative', 'choices'],
              additionalProperties: false,
            },
          },
          required: ['operation_id', 'resolution'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_game_action',
        description: promptRef('engine.protocol.016'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            command: { type: 'string' },
          },
          required: ['operation_id', 'command'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_memory_remember',
        description: promptRef('engine.protocol.017'),
        inputSchema: {
          type: 'object',
          properties: {
            operation_id: { type: 'string' },
            character: { type: 'string' },
            memory: { maxLength: MAX_MEMORY_LENGTH, type: 'string' },
            source: { maxLength: MAX_MEMORY_SOURCE_LENGTH, type: 'string' },
          },
          required: ['operation_id', 'character', 'memory'],
          additionalProperties: false,
        },
      },
      {
        name: 'anify_memory_search',
        description: promptRef('engine.protocol.018'),
        inputSchema: {
          type: 'object',
          properties: {
            character: { type: 'string' },
            query: { type: 'string' },
            limit: { minimum: 1, maximum: 20, type: 'integer' },
          },
          required: ['character'],
          additionalProperties: false,
        },
        annotations: READ_ONLY,
      },
    ],
  };
}

function emptySchema(): ToolResult {
  return { type: 'object', properties: {}, additionalProperties: false };
}
