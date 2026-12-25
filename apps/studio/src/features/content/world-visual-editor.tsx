import { useId } from 'react'
import { ImageIcon } from 'lucide-react'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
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
import { Switch } from '@/components/ui/switch'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  campaignZeroOf,
  setCampaignZeroEnabled,
  updateCampaignZero,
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

            <Field label='Cover image' className='md:col-span-2'>
              <Input
                value={coverImage}
                placeholder='assets/worlds/cover.webp or https://…'
                onChange={(event) =>
                  changeShared({
                    coverImage: optionalString(event.target.value),
                  })
                }
                onBlur={(event) =>
                  changeShared({
                    coverImage: optionalString(
                      normalizeAnifyAssetUrl(event.target.value)
                    ),
                  })
                }
              />
            </Field>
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
                <img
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

      <CampaignZeroCard pair={pair} areaIds={areaIds} onChange={onChange} />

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

function CampaignZeroCard({
  pair,
  areaIds,
  onChange,
}: {
  pair: WorldPair
  areaIds: string[]
  onChange: (pair: WorldPair) => void
}) {
  const zh = campaignZeroOf(pair.zh)
  const en = campaignZeroOf(pair.en)
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const written = [zh, en].some(
    (campaign) =>
      campaign &&
      [
        campaign.originAreaId,
        campaign.areaId,
        campaign.opening.narrative,
        ...campaign.opening.choices,
      ].some(Boolean)
  )
  const setEnabled = (enabled: boolean) =>
    onChange(setCampaignZeroEnabled(pair, enabled))
  return (
    <Card>
      <CardHeader>
        <CardTitle className='text-base'>Campaign 0</CardTitle>
      </CardHeader>
      <CardContent className='space-y-5'>
        <p className='text-sm text-muted-foreground'>
          Every new save starts in the origin town and Engine commits this
          opening as the first turn of Campaign 0. The origin connects only to
          the Campaign 0 area; Return Scrolls and deaths come back to it, and
          completion settles in the area&apos;s other town.
        </p>
        <SwitchRow
          label='Start new saves in Campaign 0'
          checked={zh !== null}
          onCheckedChange={(enabled) => {
            // The world format has no place for a Campaign 0 that is switched off.
            if (enabled || !written) return setEnabled(enabled)
            requestConfirmation({
              title: 'Delete the opening of Campaign 0?',
              desc: 'Switching Campaign 0 off deletes its areas, its opening narrative and its choices in both languages. Switching it on again starts empty.',
              confirmText: 'Delete and switch off',
              destructive: true,
              onConfirm: () => setEnabled(false),
            })
          }}
        />
        {confirmationDialog}
        {zh && en && (
          <>
            <div className='grid gap-4 md:grid-cols-2'>
              <Field label='Origin town'>
                <Input
                  aria-label='Campaign 0 origin town'
                  list='world-area-ids'
                  className='font-mono'
                  value={zh.originAreaId}
                  onChange={(event) =>
                    onChange(
                      updateCampaignZero(pair, {
                        originAreaId: event.target.value.trim(),
                      })
                    )
                  }
                />
              </Field>
              <Field label='Adventure area'>
                <Input
                  aria-label='Campaign 0 adventure area'
                  list='world-area-ids'
                  className='font-mono'
                  value={zh.areaId}
                  onChange={(event) =>
                    onChange(
                      updateCampaignZero(pair, {
                        areaId: event.target.value.trim(),
                      })
                    )
                  }
                />
              </Field>
            </div>
            <datalist id='world-area-ids'>
              {areaIds.map((id) => (
                <option key={id} value={id} />
              ))}
            </datalist>
            <BilingualField
              label='Opening narrative'
              required
              multiline
              minHeightClassName='min-h-40'
              zhValue={zh.opening.narrative}
              enValue={en.opening.narrative}
              zhPlaceholder='新存档看到的第一段叙事。'
              enPlaceholder='The first scene every new save sees.'
              onZhChange={(narrative) =>
                onChange(updateCampaignZero(pair, { zh: { narrative } }))
              }
              onEnChange={(narrative) =>
                onChange(updateCampaignZero(pair, { en: { narrative } }))
              }
            />
            {[0, 1, 2].map((index) => (
              <BilingualField
                key={index}
                label={`Opening choice ${index + 1}`}
                required
                zhValue={zh.opening.choices[index] ?? ''}
                enValue={en.opening.choices[index] ?? ''}
                onZhChange={(choice) =>
                  onChange(
                    updateCampaignZero(pair, {
                      zh: {
                        choices: zh.opening.choices.map((value, i) =>
                          i === index ? choice : value
                        ),
                      },
                    })
                  )
                }
                onEnChange={(choice) =>
                  onChange(
                    updateCampaignZero(pair, {
                      en: {
                        choices: en.opening.choices.map((value, i) =>
                          i === index ? choice : value
                        ),
                      },
                    })
                  )
                }
              />
            ))}
          </>
        )}
      </CardContent>
    </Card>
  )
}

function Field({
  label,
  className,
  children,
}: {
  label: string
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={className ? `space-y-2 ${className}` : 'space-y-2'}>
      <Label>{label}</Label>
      {children}
    </div>
  )
}

function SwitchRow({
  label,
  description,
  checked,
  onCheckedChange,
}: {
  label: string
  description?: string
  checked: boolean
  onCheckedChange: (checked: boolean) => void
}) {
  const id = useId()
  return (
    <div className='flex items-center justify-between gap-3 rounded-md border px-3 py-2.5'>
      <div className='space-y-1'>
        <Label htmlFor={id}>{label}</Label>
        {description && (
          <p id={`${id}-description`} className='text-xs text-muted-foreground'>
            {description}
          </p>
        )}
      </div>
      <Switch
        id={id}
        aria-describedby={description && `${id}-description`}
        checked={checked}
        onCheckedChange={onCheckedChange}
      />
    </div>
  )
}
