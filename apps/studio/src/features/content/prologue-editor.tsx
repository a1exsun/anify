import { useState } from 'react'
import type { Prologue } from '@anify/module-contract'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { AssetInput } from './asset-field'
import { BilingualField } from './bilingual-field'
import {
  DeleteButton,
  Empty,
  Field,
  ReferenceList,
  SectionCard,
  SwitchRow,
} from './editor-parts'
import type { StudioLocale } from './types'
import {
  editPrologue,
  effectsIssue,
  parseEffects,
  setPrologueEnabled,
  type WorldPair,
} from './world-editor-model'

const AREA_LIST = 'world-area-ids'

export function PrologueEditor({
  pair,
  areaIds,
  onChange,
}: {
  pair: WorldPair
  areaIds: string[]
  onChange: (pair: WorldPair) => void
}) {
  const zh = pair.zh.prologue as unknown as Prologue | undefined
  const en = pair.en.prologue as unknown as Prologue | undefined
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()
  const written =
    JSON.stringify([zh, en]) !==
    JSON.stringify(
      Object.values(setPrologueEnabled(pair, true)).map(
        ({ prologue }) => prologue
      )
    )
  const setEnabled = (enabled: boolean) =>
    onChange(setPrologueEnabled(pair, enabled))
  const edit = (change: (prologue: Prologue) => void, locale?: StudioLocale) =>
    onChange(editPrologue(pair, change, locale))

  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Prologue</CardTitle>
        </CardHeader>
        <CardContent className='space-y-5'>
          <p className='text-sm text-muted-foreground'>
            Every new save starts in the origin town, which only leads into the
            adventure area, and goes through one step in each turn. The last
            step ends the prologue in the area&apos;s other town.
          </p>
          <SwitchRow
            label='Start new saves with a prologue'
            checked={zh !== undefined}
            onCheckedChange={(enabled) => {
              // The world format has no place for a prologue that is switched off.
              if (enabled || !written) return setEnabled(enabled)
              requestConfirmation({
                title: 'Delete the prologue?',
                desc: 'Switching the prologue off deletes its areas, its opening, its pictures and all its steps in both languages. Switching it on again starts empty.',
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
                {(
                  [
                    ['originAreaId', 'Origin town'],
                    ['areaId', 'Adventure area'],
                  ] as const
                ).map(([key, label]) => (
                  <Field key={key} label={label}>
                    <Input
                      aria-label={`Prologue ${label.toLowerCase()}`}
                      list={AREA_LIST}
                      className='font-mono'
                      value={zh[key]}
                      onChange={(event) =>
                        edit((prologue) => {
                          prologue[key] = event.target.value.trim()
                        })
                      }
                    />
                  </Field>
                ))}
              </div>
              <ReferenceList id={AREA_LIST} values={areaIds} />
              <PrologueText
                label='Opening narrative'
                zh={zh.opening.narrative}
                en={en.opening.narrative}
                multiline
                onChange={(text, locale) =>
                  edit((prologue) => {
                    prologue.opening.narrative = text
                  }, locale)
                }
              />
              {zh.opening.choices.map((choice, index) => (
                <PrologueText
                  key={index}
                  label={`Opening choice ${index + 1}`}
                  zh={choice}
                  en={en.opening.choices[index]}
                  onChange={(text, locale) =>
                    edit((prologue) => {
                      prologue.opening.choices[index] = text
                    }, locale)
                  }
                />
              ))}
              <PrologueText
                label='Guide for the game master'
                zh={zh.guide}
                en={en.guide}
                multiline
                onChange={(text, locale) =>
                  edit((prologue) => {
                    prologue.guide = text
                  }, locale)
                }
              />
            </>
          )}
        </CardContent>
      </Card>
      {zh && en && (
        <>
          <SectionCard
            title='Opening pictures'
            hint='The player leafs through them before the first scene.'
            addLabel='Add picture'
            onAdd={() =>
              edit((prologue) => {
                prologue.pictures = [
                  ...(prologue.pictures ?? []),
                  { image: '', text: '' },
                ]
              })
            }
          >
            {!zh.pictures?.length && <Empty>No opening pictures.</Empty>}
            {zh.pictures?.map((picture, index) => (
              <div key={index} className='space-y-4 rounded-md border p-4'>
                <div className='grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]'>
                  <AssetInput
                    label={`Picture ${index + 1}`}
                    value={picture.image}
                    onChange={(image) =>
                      edit((prologue) => {
                        prologue.pictures![index].image = image
                      })
                    }
                  />
                  <DeleteButton
                    label={`Delete picture ${index + 1}`}
                    onClick={() =>
                      edit((prologue) => {
                        prologue.pictures!.splice(index, 1)
                      })
                    }
                  />
                </div>
                <PrologueText
                  label={`Picture ${index + 1} text`}
                  zh={picture.text}
                  en={en.pictures?.[index]?.text}
                  onChange={(text, locale) =>
                    edit((prologue) => {
                      prologue.pictures![index].text = text
                    }, locale)
                  }
                />
              </div>
            ))}
          </SectionCard>
          <SectionCard
            title='Steps'
            hint='One for each turn of the player. New steps go before the last one, which ends the prologue.'
            addLabel='Add step'
            onAdd={() =>
              edit((prologue) => {
                prologue.steps.splice(-1, 0, { story: '' })
              })
            }
          >
            {zh.steps.map((step, index) => (
              <div key={index} className='space-y-4 rounded-md border p-4'>
                <div className='flex items-center justify-between'>
                  <p className='text-sm font-medium'>
                    Step {index + 1} of {zh.steps.length}
                  </p>
                  {zh.steps.length > 1 && (
                    <DeleteButton
                      label={`Delete step ${index + 1}`}
                      onClick={() =>
                        edit((prologue) => {
                          prologue.steps.splice(index, 1)
                        })
                      }
                    />
                  )}
                </div>
                <PrologueText
                  label={`Step ${index + 1} story`}
                  zh={step.story}
                  en={en.steps[index]?.story}
                  multiline
                  onChange={(text, locale) =>
                    edit((prologue) => {
                      prologue.steps[index].story = text
                    }, locale)
                  }
                />
                <PrologueText
                  label={`Step ${index + 1} hint`}
                  required={Boolean(step.hint || en.steps[index]?.hint)}
                  zh={step.hint}
                  en={en.steps[index]?.hint}
                  onChange={(text, locale) =>
                    edit((prologue) => {
                      if (text) prologue.steps[index].hint = text
                      else delete prologue.steps[index].hint
                    }, locale)
                  }
                />
                <EffectsField
                  label={`Step ${index + 1} effects`}
                  zh={step.effects}
                  en={en.steps[index]?.effects}
                  onChange={(effects, locale) =>
                    edit((prologue) => {
                      const target = prologue.steps[index]
                      if (effects === undefined) delete target.effects
                      else target.effects = effects as typeof target.effects
                    }, locale)
                  }
                />
              </div>
            ))}
          </SectionCard>
        </>
      )}
    </>
  )
}

function PrologueText({
  label,
  zh = '',
  en = '',
  required = true,
  multiline,
  onChange,
}: {
  label: string
  zh?: string
  en?: string
  required?: boolean
  multiline?: boolean
  onChange: (text: string, locale: StudioLocale) => void
}) {
  return (
    <BilingualField
      label={label}
      required={required}
      multiline={multiline}
      zhValue={zh}
      enValue={en}
      onZhChange={(text) => onChange(text, 'zh')}
      onEnChange={(text) => onChange(text, 'en')}
    />
  )
}

/** What Engine does in a step, as JSON. Only its texts may differ between the languages. */
function EffectsField({
  label,
  zh,
  en,
  onChange,
}: {
  label: string
  zh: unknown
  en: unknown
  onChange: (effects: unknown, locale: StudioLocale) => void
}) {
  const [typed, setTyped] = useState({ zh: '', en: '' })
  /** What was typed, as long as it still means the value, so that the cursor stays where it is. */
  const textOf = (value: unknown, text: string) => {
    if (JSON.stringify(parseEffects(text)) === JSON.stringify(value))
      return text
    return typeof value === 'string' ? value : JSON.stringify(value, null, 2)
  }
  const change = (text: string, locale: StudioLocale) => {
    setTyped((current) => ({ ...current, [locale]: text }))
    onChange(parseEffects(text), locale)
  }
  const issues = [
    ['中文', effectsIssue(zh)],
    ['EN', effectsIssue(en)],
  ].filter(([, issue]) => issue)
  return (
    <div className='space-y-2'>
      <PrologueText
        label={label}
        required={false}
        multiline
        zh={textOf(zh, typed.zh)}
        en={textOf(en, typed.en)}
        onChange={change}
      />
      <p role='status' className='text-xs text-destructive empty:hidden'>
        {issues.map(([language, issue]) => `${language}: ${issue}`).join(' ')}
      </p>
    </div>
  )
}
