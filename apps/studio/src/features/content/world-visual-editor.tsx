import { ImageIcon } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { AssetImage, AssetInput } from './asset-field'
import { resolveAnifyAssetUrl } from './asset-preview'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import { Field, SwitchRow } from './editor-parts'
import { PrologueEditor } from './prologue-editor'
import {
  updateWorldPair,
  WORLD_TYPES,
  type WorldPair,
} from './world-editor-model'

type WorldVisualEditorProps = {
  pair: WorldPair
  areaIds: string[]
  characterIds: string[]
  onChange: (pair: WorldPair) => void
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value.trim() : undefined
}

function recordString(record: WorldPair['zh'], key: string): string {
  return typeof record[key] === 'string' ? record[key] : ''
}

function referenceList(value: string): string[] {
  return [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    ),
  ]
}

export function WorldVisualEditor({
  pair,
  areaIds,
  characterIds,
  onChange,
}: WorldVisualEditorProps) {
  const world = pair.zh
  const coverImage = recordString(world, 'coverImage')
  const coverPreview = resolveAnifyAssetUrl(coverImage)
  const changeShared = (
    patch: Parameters<typeof updateWorldPair>[1]['shared']
  ) => onChange(updateWorldPair(pair, { shared: patch }))

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>World details</CardTitle>
        </CardHeader>
        <CardContent className='space-y-5'>
          <div className='max-w-2xl'>
            <Field label='ID'>
              <Input className='font-mono' value={world.id} readOnly />
            </Field>
          </div>
          <BilingualField
            label='Name'
            required
            zhValue={pair.zh.name}
            enValue={pair.en.name}
            zhPlaceholder='世界名称'
            enPlaceholder='World name'
            onZhChange={(name) =>
              onChange(updateWorldPair(pair, { zh: { name } }))
            }
            onEnChange={(name) =>
              onChange(updateWorldPair(pair, { en: { name } }))
            }
          />
          <BilingualField
            label='Description'
            required
            multiline
            minHeightClassName='min-h-28'
            zhValue={pair.zh.description}
            enValue={pair.en.description}
            zhPlaceholder='向玩家和 AI 说明这个世界。'
            enPlaceholder='Describe this world for players and AI context.'
            onZhChange={(description) =>
              onChange(updateWorldPair(pair, { zh: { description } }))
            }
            onEnChange={(description) =>
              onChange(updateWorldPair(pair, { en: { description } }))
            }
          />

          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='Version'>
              <Input
                value={world.version}
                onChange={(event) =>
                  changeShared({ version: event.target.value })
                }
              />
            </Field>
            <Field label='Type'>
              <Select
                value={world.type}
                onValueChange={(type) => changeShared({ type })}
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {WORLD_TYPES.map((type) => (
                    <SelectItem key={type} value={type}>
                      {type}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </Field>

            <AssetInput
              label='Cover image'
              value={coverImage}
              className='md:col-span-2'
              onChange={(value) =>
                changeShared({ coverImage: optionalString(value) })
              }
            />
            <Field label='Default character' className='md:col-span-2'>
              <Input
                list='world-character-ids'
                className='font-mono'
                value={recordString(world, 'defaultCharacter')}
                onChange={(event) =>
                  changeShared({
                    defaultCharacter: optionalString(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Initial adventure party' className='md:col-span-2'>
              <Input
                aria-label='Initial adventure party'
                value={
                  Array.isArray(world.initialPartyCharacterIds)
                    ? world.initialPartyCharacterIds.join(', ')
                    : ''
                }
                placeholder='Comma-separated character IDs; empty means solo'
                onChange={(event) =>
                  changeShared({
                    initialPartyCharacterIds: referenceList(event.target.value),
                  })
                }
              />
            </Field>
          </div>

          <datalist id='world-character-ids'>
            {characterIds.map((id) => (
              <option key={id} value={id} />
            ))}
          </datalist>

          {coverImage && (
            <div className='overflow-hidden rounded-md border bg-muted/30'>
              {coverPreview ? (
                <AssetImage
                  src={coverPreview}
                  alt='World cover preview'
                  className='max-h-56 w-full object-cover'
                />
              ) : (
                <div className='flex h-28 items-center justify-center gap-2 text-sm text-muted-foreground'>
                  <ImageIcon className='size-4' /> Preview unavailable
                </div>
              )}
            </div>
          )}

          <div className='grid gap-3 sm:grid-cols-2'>
            <SwitchRow
              label='Available'
              description='When on, players see this world in the adventure list and can enter it. When off, they cannot, but published content stays public. Takes effect the next time you publish.'
              checked={world.available}
              onCheckedChange={(available) => changeShared({ available })}
            />
          </div>
        </CardContent>
      </Card>

      <PrologueEditor pair={pair} areaIds={areaIds} onChange={onChange} />

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Metadata timestamps</CardTitle>
        </CardHeader>
        <CardContent className='space-y-5'>
          <div className='grid gap-4 md:grid-cols-2'>
            <Field label='Created at'>
              <Input
                value={recordString(world, 'createdAt')}
                placeholder='ISO timestamp'
                onChange={(event) =>
                  changeShared({
                    createdAt: optionalString(event.target.value),
                  })
                }
              />
            </Field>
            <Field label='Updated at'>
              <Input
                value={recordString(world, 'updatedAt')}
                placeholder='ISO timestamp'
                onChange={(event) =>
                  changeShared({
                    updatedAt: optionalString(event.target.value),
                  })
                }
              />
            </Field>
          </div>
        </CardContent>
      </Card>
    </div>
  )
}
