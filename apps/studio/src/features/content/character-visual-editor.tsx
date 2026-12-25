import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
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
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  addCharacterPair,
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
import {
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
          key={activeSelectedId}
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
  const [idDraft, setIdDraft] = useState(zhCharacter.id)
  const portrait = stringValue(zhCharacter, 'portrait')
  const portraitPreviewUrl = resolveAnifyAssetUrl(portrait)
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

  const commitId = () => {
    try {
      const next = renameCharacterPair(collection, zhCharacter.id, idDraft)
      const nextId = idDraft.trim()
      onChange(next)
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhCharacter.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename character.'
      )
    }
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
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={deleteCharacter}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-4'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='ID' className='md:col-span-2'>
              <Input
                value={idDraft}
                className='font-mono'
                onChange={(event) => setIdDraft(event.target.value)}
                onBlur={commitId}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') event.currentTarget.blur()
                  if (event.key === 'Escape') {
                    setIdDraft(zhCharacter.id)
                    event.currentTarget.blur()
                  }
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
            <Field
              label='Portrait URL or Anify Assets path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                placeholder='anthromyth/img/charactor/Lynn-Tale.png'
                value={portrait}
                onChange={(event) =>
                  changeShared({
                    portrait: optionalString(event.target.value),
                  })
                }
                onBlur={() => {
                  const normalizedPortrait = normalizeAnifyAssetUrl(portrait)
                  if (normalizedPortrait !== portrait) {
                    changeShared({
                      portrait: optionalString(normalizedPortrait),
                    })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {portraitPreviewUrl ? (
                <img
                  src={portraitPreviewUrl}
                  alt='Character portrait preview'
                  className='max-h-20 max-w-full object-contain'
                />
              ) : (
                <div className='flex items-center gap-2 text-xs text-muted-foreground'>
                  <ImageIcon className='size-4' /> No portrait preview
                </div>
              )}
            </div>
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
              <Input
                type='number'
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
                  <Input
                    type='number'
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
              placeholder='anify-lynn'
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

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: ReactNode
}) {
  return (
    <div className={cn('space-y-2', className)}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}
