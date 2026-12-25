type FieldSpec = { key: string; required?: boolean }
export type RecordSpec = {
  fields?: FieldSpec[]
  arrays?: Record<string, RecordSpec>
  objects?: Record<string, RecordSpec>
  stringArrays?: string[]
}

const NAME_DESCRIPTION: RecordSpec = {
  fields: [
    { key: 'name', required: true },
    { key: 'description', required: true },
  ],
}

export const DIMENSION_SPECS: Record<string, RecordSpec> = {
  'metadata:world': {
    ...NAME_DESCRIPTION,
    objects: {
      campaignZero: {
        objects: {
          opening: {
            fields: [{ key: 'narrative', required: true }],
            stringArrays: ['choices'],
          },
        },
      },
    },
  },
  'metadata:areas': { fields: [{ key: 'name', required: true }] },
  'metadata:characters': {
    fields: [
      { key: 'name', required: true },
      { key: 'title' },
      { key: 'description', required: true },
      { key: 'personality' },
      { key: 'backstory' },
      { key: 'greeting' },
    ],
  },
  'metadata:outfits': NAME_DESCRIPTION,
  'metadata:equipment': NAME_DESCRIPTION,
  'metadata:items': NAME_DESCRIPTION,
  'metadata:quests': {
    ...NAME_DESCRIPTION,
    arrays: {
      objectives: {
        fields: [{ key: 'description', required: true }],
      },
    },
  },
  'metadata:scenes': {
    fields: [{ key: 'name', required: true }, { key: 'description' }],
  },
  'metadata:enemies': NAME_DESCRIPTION,
  'metadata:grimoire': NAME_DESCRIPTION,
  'metadata:realms': {
    ...NAME_DESCRIPTION,
    stringArrays: ['requirements'],
  },
  'metadata:regions': {
    fields: [{ key: 'name', required: true }, { key: 'description' }],
    stringArrays: ['requirements'],
  },
  campaigns: {
    fields: [
      { key: 'title', required: true },
      { key: 'summary', required: true },
      { key: 'worldview', required: true },
      { key: 'presetStory', required: true },
    ],
    arrays: {
      presetCharacters: {
        fields: [
          { key: 'name', required: true },
          { key: 'summary', required: true },
          { key: 'role' },
        ],
      },
      tasks: {
        fields: [
          { key: 'title', required: true },
          { key: 'objective', required: true },
          { key: 'gmGuidance' },
        ],
      },
    },
  },
  sceneCatalog: { fields: [{ key: 'name', required: true }, { key: 'description' }] },
}

