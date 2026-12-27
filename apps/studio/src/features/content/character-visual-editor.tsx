import { useMemo, useState, type ReactNode } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { AssetField } from './asset-field'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  addCharacterPair,
  changeBattlePicture,
  CHARACTER_ATTRIBUTE_NAMES,
  CHARACTER_ROLES,
  deleteCharacterPair,
  FAVORABILITY_RANGE,
  normalizeCharacterInteger,
  normalizeFavorability,
  renameCharacterPair,
  updateCharacterPair,
  type CharacterCollection,
  type CharacterLocalizedPatch,
  type CharacterRecord,
  type CharacterSharedPatch,
} from './character-editor-model'
import { IdInput, NumberInput } from './draft-input'
import { Field } from './editor-parts'
import { isJsonObject } from './editor-values'
import {
  DeleteEntryButton,
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import { Live2dAssetField } from './live2d-asset-field'

type CharacterVisualEditorProps = {
  collection: CharacterCollection
  actions?: ReactNode
  onChange: (collection: CharacterCollection) => void
}

function stringValue(
  character: CharacterRecord,
  key: string,
  fallback = ''
): string {
  return typeof character[key] === 'string' ? character[key] : fallback
}

function numberValue(
  character: CharacterRecord,
  key: string,
  fallback: number
): number {
  return typeof character[key] === 'number' ? character[key] : fallback
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value : undefined
}

function stringListValue(character: CharacterRecord, key: string): string[] {
  const value = character[key]
  return Array.isArray(value)
    ? value.filter((entry): entry is string => typeof entry === 'string')
    : []
}

function parseReferenceList(value: string): string[] | undefined {
  const entries = value
    .split(/[\n,]/)
    .map((entry) => entry.trim())
    .filter(Boolean)
  return entries.length ? [...new Set(entries)] : undefined
}

export function CharacterVisualEditor({
  collection,
  actions,
  onChange,
}: CharacterVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((character) => character.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeSelectedId = ids.includes(selectedId) ? selectedId : ''
  const selectedIndex = collection.zh.findIndex(
    (character) => character.id === activeSelectedId
  )
  const zhCharacter =
    selectedIndex >= 0 ? collection.zh[selectedIndex] : undefined
  const enCharacter =
    selectedIndex >= 0 ? collection.en[selectedIndex] : undefined

  const addCharacter = () => {
    const result = addCharacterPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhCharacter && enCharacter) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={
            stringValue(enCharacter, 'name') ||
            stringValue(zhCharacter, 'name') ||
            zhCharacter.id
          }
          id={zhCharacter.id}
          actions={actions}
          backLabel='Back to characters'
          onBack={() => setSelectedId('')}
        />
        <CharacterDetails
          collection={collection}
          zhCharacter={zhCharacter}
          enCharacter={enCharacter}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Characters'
      description='Manage player-facing characters and their Engine attributes.'
      addLabel='Add Character'
      rows={collection.zh.map((character, index) => ({
        id: character.id,
        title:
          stringValue(collection.en[index], 'name') ||
          stringValue(character, 'name') ||
          character.id,
        searchText: `${stringValue(character, 'description')} ${stringValue(collection.en[index], 'description')}`,
        cells: {
          role: stringValue(character, 'role') || '—',
          favorability: numberValue(character, 'baseFavorability', 0),
        },
      }))}
      columns={[
        { key: 'role', label: 'Role', className: 'w-36' },
        {
          key: 'favorability',
          label: 'Favorability',
          className: 'w-32',
          hideable: true,
        },
      ]}
      actions={actions}
      emptyMessage='No characters yet. Add the first bilingual character.'
      onAdd={addCharacter}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteCharacterPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteCharacterPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function CharacterDetails({
  collection,
  zhCharacter,
  enCharacter,
  onChange,
  onSelect,
}: {
  collection: CharacterCollection
  zhCharacter: CharacterRecord
  enCharacter: CharacterRecord
  onChange: (collection: CharacterCollection) => void
  onSelect: (id: string) => void
}) {
  const portrait = stringValue(zhCharacter, 'portrait')
  const battle = isJsonObject(zhCharacter.battle) ? zhCharacter.battle : {}
  const aliases = stringListValue(zhCharacter, 'aliases')
  const questIds = stringListValue(zhCharacter, 'quests')

  const changeShared = (patch: CharacterSharedPatch) => {
    onChange(updateCharacterPair(collection, zhCharacter.id, { shared: patch }))
  }

  const changeLocalized = (
    locale: 'zh' | 'en',
    patch: CharacterLocalizedPatch
  ) => {
    onChange(
      updateCharacterPair(collection, zhCharacter.id, { [locale]: patch })
    )
  }

  const deleteCharacter = () => {
    onChange(deleteCharacterPair(collection, zhCharacter.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Character profile</CardTitle>
          <DeleteEntryButton
            id={zhCharacter.id}
            name={
              stringValue(enCharacter, 'name') ||
              stringValue(zhCharacter, 'name')
            }
            onDelete={deleteCharacter}
          />
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='ID' className='md:col-span-2'>
              <IdInput
                id={zhCharacter.id}
                onRename={(nextId) => {
                  onChange(
                    renameCharacterPair(collection, zhCharacter.id, nextId)
                  )
                  onSelect(nextId)
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={stringValue(zhCharacter, 'name')}
                enValue={stringValue(enCharacter, 'name')}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Title'
                required={Boolean(
                  stringValue(zhCharacter, 'title') ||
                  stringValue(enCharacter, 'title')
                )}
                zhValue={stringValue(zhCharacter, 'title')}
                enValue={stringValue(enCharacter, 'title')}
                onZhChange={(title) =>
                  changeLocalized('zh', { title: optionalString(title) })
                }
                onEnChange={(title) =>
                  changeLocalized('en', { title: optionalString(title) })
                }
              />
            </div>
            <Field label='Aliases' className='md:col-span-2 xl:col-span-4'>
              <Textarea
                aria-label='Aliases'
                value={aliases.join('\n')}
                placeholder='One other name per line, in any language'
                className='min-h-20'
                onChange={({ target: { value } }) =>
                  changeShared({
                    aliases: value ? value.split('\n') : undefined,
                  })
                }
                // Not while typing, which would take away every new line and space.
                onBlur={({ target: { value } }) => {
                  const cleaned = parseReferenceList(value)
                  if (value !== (cleaned ?? []).join('\n'))
                    changeShared({ aliases: cleaned })
                }}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={stringValue(zhCharacter, 'description')}
                enValue={stringValue(enCharacter, 'description')}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Role'>
              <Select
                value={stringValue(zhCharacter, 'role', 'npc')}
                onValueChange={(role) => changeShared({ role })}
              >
                <SelectTrigger className='w-full'>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {CHARACTER_ROLES.map((role) => (
                    <SelectItem key={role} value={role}>
                      {role}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>
            <Live2dAssetField
              value={stringValue(zhCharacter, 'live2d')}
              onChange={(value) =>
                changeShared({ live2d: optionalString(value) })
              }
            />
            <AssetField
              label='Portrait'
              value={portrait}
              previewAlt='Character portrait preview'
              onChange={(portrait) =>
                changeShared({ portrait: optionalString(portrait) })
              }
            />
            {(['front', 'back'] as const).map((side) => (
              <AssetField
                key={side}
                label={`Battle ${side}`}
                value={typeof battle[side] === 'string' ? battle[side] : ''}
                previewAlt={`Battle ${side} preview`}
                onChange={(value) =>
                  changeShared({
                    battle: changeBattlePicture(battle, side, value),
                  })
                }
              />
            ))}
            <p className='text-xs text-muted-foreground md:col-span-2 xl:col-span-4'>
              The figure in battle, seen from the front and from behind. Fill in
              both, or neither to use the portrait.
            </p>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Gameplay</CardTitle>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2'>
            <Field label='Location / Area ID'>
              <Input
                value={stringValue(zhCharacter, 'location')}
                placeholder='market-quarter'
                onChange={(event) =>
                  changeShared({
                    location: optionalString(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Base favorability'>
              <NumberInput
                min={FAVORABILITY_RANGE.min}
                max={FAVORABILITY_RANGE.max}
                step={1}
                value={numberValue(zhCharacter, 'baseFavorability', 0)}
                onChange={(event) =>
                  changeShared({
                    baseFavorability: normalizeFavorability(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Quest IDs' className='md:col-span-2'>
              <Textarea
                value={questIds.join('\n')}
                placeholder={'quest-one\nquest-two'}
                className='min-h-20 font-mono text-xs'
                onChange={(event) =>
                  changeShared({
                    quests: parseReferenceList(event.target.value),
                  })
                }
              />
            </Field>
          </div>
          <div className='space-y-3 rounded-md border p-3'>
            <div>
              <Label>Base attributes</Label>
              <p className='text-xs text-muted-foreground'>
                Custom attributes are preserved and remain available in JSON
                mode.
              </p>
            </div>
            <div className='grid gap-3 sm:grid-cols-2 xl:grid-cols-5'>
              {CHARACTER_ATTRIBUTE_NAMES.map((name) => (
                <Field key={name} label={name}>
                  <NumberInput
                    step={1}
                    value={zhCharacter.attributes[name]}
                    onChange={(event) =>
                      changeShared({
                        attributes: {
                          ...zhCharacter.attributes,
                          [name]: normalizeCharacterInteger(
                            event.target.value,
                            10
                          ),
                        },
                      })
                    }
                  />
                </Field>
              ))}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Narrative and AI behavior</CardTitle>
        </CardHeader>
        <CardContent className='space-y-5'>
          {(
            [
              ['Personality', 'personality', 'min-h-24'],
              ['Backstory', 'backstory', 'min-h-28'],
              ['Greeting', 'greeting', 'min-h-20'],
            ] as const
          ).map(([label, key, minHeightClassName]) => {
            const zhValue = stringValue(zhCharacter, key)
            const enValue = stringValue(enCharacter, key)
            return (
              <BilingualField
                key={key}
                label={label}
                required={Boolean(zhValue || enValue)}
                multiline
                minHeightClassName={minHeightClassName}
                zhValue={zhValue}
                enValue={enValue}
                onZhChange={(value) =>
                  changeLocalized('zh', { [key]: optionalString(value) })
                }
                onEnChange={(value) =>
                  changeLocalized('en', { [key]: optionalString(value) })
                }
              />
            )
          })}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Codex integration</CardTitle>
        </CardHeader>
        <CardContent>
          <Field label='Codex plugin ID'>
            <Input
              value={stringValue(zhCharacter, 'codexPluginId')}
              placeholder='anify-name'
              onChange={(event) =>
                changeShared({
                  codexPluginId: optionalString(event.target.value),
                })
              }
            />
          </Field>
        </CardContent>
      </Card>
    </div>
  )
}
