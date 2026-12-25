import { useMemo, useState, type ReactNode } from 'react'
import { ImageIcon, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { normalizeAnifyAssetUrl, resolveAnifyAssetUrl } from './asset-url'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  EntityCollectionList,
  EntityEditorHeader,
} from './entity-collection-layout'
import {
  ABILITY_ELEMENTS,
  ABILITY_TYPES,
  ACTION_CONDITION_TYPES,
  ACTION_EFFECT_TYPES,
  ACTION_OPERATORS,
  ACTION_RANGES,
  ACTION_RESOURCES,
  ACTION_STATS,
  ACTION_TARGETS,
  addAbilityPair,
  DAMAGE_TYPES,
  deleteAbilityPair,
  emptyActionRule,
  newCondition,
  newEffect,
  normalizeAbilityInteger,
  renameAbilityPair,
  updateAbilityPair,
  type AbilityCollection,
  type AbilityLocalizedPatch,
  type AbilityRecord,
  type AbilitySharedPatch,
  type ActionConditionRecord,
  type ActionEffectRecord,
  type ActionRuleRecord,
} from './grimoire-editor-model'
import type { JsonValue } from './types'

type Props = {
  collection: AbilityCollection
  actions?: ReactNode
  onChange: (collection: AbilityCollection) => void
}

function text(record: Record<string, unknown>, key: string, fallback = '') {
  return typeof record[key] === 'string' ? record[key] : fallback
}

function number(record: Record<string, unknown>, key: string, fallback = 0) {
  return typeof record[key] === 'number' ? record[key] : fallback
}

function bool(record: Record<string, unknown>, key: string, fallback = false) {
  return typeof record[key] === 'boolean' ? record[key] : fallback
}

export function GrimoireVisualEditor({ collection, actions, onChange }: Props) {
  const ids = useMemo(
    () => collection.zh.map((ability) => ability.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((ability) => ability.id === activeId)
  const zhAbility = index >= 0 ? collection.zh[index] : undefined
  const enAbility = index >= 0 ? collection.en[index] : undefined

  const add = () => {
    const result = addAbilityPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  if (zhAbility && enAbility) {
    return (
      <div className='min-w-0 space-y-4'>
        <EntityEditorHeader
          title={enAbility.name || zhAbility.name || zhAbility.id}
          id={zhAbility.id}
          actions={actions}
          backLabel='Back to abilities'
          onBack={() => setSelectedId('')}
        />
        <AbilityDetails
          key={activeId}
          collection={collection}
          zhAbility={zhAbility}
          enAbility={enAbility}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  return (
    <EntityCollectionList
      title='Abilities'
      description='Manage ability types, learning rules, and Engine actions.'
      addLabel='Add Ability'
      rows={collection.zh.map((ability, abilityIndex) => ({
        id: ability.id,
        title: collection.en[abilityIndex].name || ability.name || ability.id,
        searchText: `${ability.description ?? ''} ${collection.en[abilityIndex].description ?? ''}`,
        cells: {
          type: text(ability, 'type') || '—',
          element: text(ability, 'element') || '—',
          cooldown:
            ability.action && typeof ability.action.cooldownTurns === 'number'
              ? ability.action.cooldownTurns
              : '—',
        },
      }))}
      columns={[
        { key: 'type', label: 'Type', className: 'w-32' },
        { key: 'element', label: 'Element', className: 'w-32', hideable: true },
        {
          key: 'cooldown',
          label: 'Cooldown Turns',
          className: 'w-28',
          hideable: true,
        },
      ]}
      actions={actions}
      emptyMessage='No abilities yet. Add the first bilingual ability.'
      onAdd={add}
      onOpen={setSelectedId}
      onDelete={(id) => onChange(deleteAbilityPair(collection, id))}
      onDeleteMany={(deleteIds) =>
        onChange(
          deleteIds.reduce(
            (current, id) => deleteAbilityPair(current, id),
            collection
          )
        )
      }
    />
  )
}

function AbilityDetails({
  collection,
  zhAbility,
  enAbility,
  onChange,
  onSelect,
}: Props & {
  zhAbility: AbilityRecord
  enAbility: AbilityRecord
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhAbility.id)
  const preview = resolveAnifyAssetUrl(zhAbility.icon)
  const changeShared = (patch: AbilitySharedPatch) =>
    onChange(updateAbilityPair(collection, zhAbility.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: AbilityLocalizedPatch) =>
    onChange(updateAbilityPair(collection, zhAbility.id, { [locale]: patch }))
  const commitId = () => {
    try {
      const id = idDraft.trim()
      onChange(renameAbilityPair(collection, zhAbility.id, id))
      onSelect(id)
      setIdDraft(id)
    } catch (error) {
      setIdDraft(zhAbility.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename ability.'
      )
    }
  }
  const remove = () => {
    onChange(deleteAbilityPair(collection, zhAbility.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Ability details</CardTitle>
          <Button
            type='button'
            variant='destructive'
            size='sm'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-5'>
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='ID' className='md:col-span-2'>
              <Input
                className='font-mono'
                value={idDraft}
                onChange={(event) => setIdDraft(event.target.value)}
                onBlur={commitId}
              />
            </Field>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Name'
                required
                zhValue={zhAbility.name}
                enValue={enAbility.name}
                onZhChange={(name) => changeLocalized('zh', { name })}
                onEnChange={(name) => changeLocalized('en', { name })}
              />
            </div>
            <div className='md:col-span-2 xl:col-span-4'>
              <BilingualField
                label='Description'
                required
                multiline
                zhValue={zhAbility.description}
                enValue={enAbility.description}
                onZhChange={(description) =>
                  changeLocalized('zh', { description })
                }
                onEnChange={(description) =>
                  changeLocalized('en', { description })
                }
              />
            </div>
            <Field label='Type'>
              <Choice
                value={zhAbility.type}
                options={ABILITY_TYPES}
                onChange={(type) => changeShared({ type })}
              />
            </Field>
            <Field label='Element'>
              <Choice
                value={zhAbility.element}
                options={ABILITY_ELEMENTS}
                onChange={(element) => changeShared({ element })}
              />
            </Field>
            <Field
              label='Icon or image URL/path'
              className='md:col-span-2 xl:col-span-3'
            >
              <Input
                value={zhAbility.icon}
                placeholder='🔥 or anthromyth/img/.../icon.png'
                onChange={(event) => changeShared({ icon: event.target.value })}
                onBlur={() => {
                  const normalized = normalizeAnifyAssetUrl(zhAbility.icon)
                  if (normalized !== zhAbility.icon) {
                    changeShared({ icon: normalized })
                  }
                }}
              />
            </Field>
            <div className='flex min-h-20 items-center justify-center rounded-md border bg-muted/30 p-2'>
              {preview ? (
                <img
                  src={preview}
                  alt='Ability icon preview'
                  className='max-h-20 max-w-full object-contain'
                />
              ) : zhAbility.icon ? (
                <span className='text-4xl'>{zhAbility.icon}</span>
              ) : (
                <ImageIcon className='size-5 text-muted-foreground' />
              )}
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className='text-base'>Learning</CardTitle>
        </CardHeader>
        <CardContent className='grid gap-4 md:grid-cols-3'>
          <BooleanField
            label='Player learnable'
            checked={zhAbility.playerLearnable}
            onChange={(playerLearnable) => changeShared({ playerLearnable })}
          />
          <OptionalInteger
            label='Learn level'
            value={zhAbility.learnLevel}
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            disabled={!zhAbility.playerLearnable}
            onChange={(learnLevel) => changeShared({ learnLevel })}
          />
          <OptionalInteger
            label='Max level'
            value={zhAbility.maxLevel}
            min={1}
            max={Number.MAX_SAFE_INTEGER}
            disabled={!zhAbility.playerLearnable}
            onChange={(maxLevel) => changeShared({ maxLevel })}
          />
        </CardContent>
      </Card>

      <ActionEditor
        action={zhAbility.action}
        onChange={(action) => changeShared({ action })}
      />
    </div>
  )
}

export function ActionEditor({
  action,
  onChange,
}: {
  action?: ActionRuleRecord
  onChange: (action: ActionRuleRecord | undefined) => void
}) {
  const patch = (value: Partial<ActionRuleRecord>) => {
    if (!action) return
    const next = { ...action }
    for (const [key, patchValue] of Object.entries(value)) {
      if (patchValue === undefined) delete next[key]
      else next[key] = patchValue as JsonValue
    }
    onChange(next)
  }
  const conditions = action?.conditions ?? []
  const effects = action?.effects ?? []
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <div>
          <CardTitle className='text-base'>Action rule</CardTitle>
          <p className='mt-1 text-xs text-muted-foreground'>
            Optional Engine execution rule for active or passive abilities.
          </p>
        </div>
        <BooleanField
          label='Enabled'
          checked={Boolean(action)}
          onChange={(enabled) =>
            onChange(enabled ? emptyActionRule() : undefined)
          }
        />
      </CardHeader>
      {action && (
        <CardContent className='space-y-5'>
          <div className='grid gap-4 md:grid-cols-2'>
            <Field label='Target'>
              <Choice
                value={action.target}
                options={ACTION_TARGETS}
                onChange={(target) => patch({ target })}
              />
            </Field>
            <OptionalInteger
              label='Cooldown turns'
              value={action.cooldownTurns}
              min={ACTION_RANGES.cooldownTurns.min}
              max={ACTION_RANGES.cooldownTurns.max}
              onChange={(cooldownTurns) => patch({ cooldownTurns })}
            />
          </div>
          <NestedSection
            title='Conditions'
            onAdd={() => patch({ conditions: [...conditions, newCondition()] })}
          >
            {conditions.length === 0 ? (
              <Empty>No conditions.</Empty>
            ) : (
              conditions.map((condition, index) => (
                <ConditionEditor
                  key={index}
                  condition={condition}
                  onChange={(next) =>
                    patch({
                      conditions: conditions.map((entry, entryIndex) =>
                        entryIndex === index ? next : entry
                      ),
                    })
                  }
                  onDelete={() =>
                    patch({
                      conditions: conditions.filter(
                        (_, entryIndex) => entryIndex !== index
                      ),
                    })
                  }
                />
              ))
            )}
          </NestedSection>
          <NestedSection
            title='Effects'
            onAdd={() => patch({ effects: [...effects, newEffect()] })}
          >
            {effects.length === 0 ? (
              <Empty>No effects.</Empty>
            ) : (
              effects.map((effect, index) => (
                <EffectEditor
                  key={index}
                  effect={effect}
                  onChange={(next) =>
                    patch({
                      effects: effects.map((entry, entryIndex) =>
                        entryIndex === index ? next : entry
                      ),
                    })
                  }
                  onDelete={() =>
                    patch({
                      effects: effects.filter(
                        (_, entryIndex) => entryIndex !== index
                      ),
                    })
                  }
                />
              ))
            )}
          </NestedSection>
        </CardContent>
      )}
    </Card>
  )
}

function ConditionEditor({
  condition,
  onChange,
  onDelete,
}: {
  condition: ActionConditionRecord
  onChange: (condition: ActionConditionRecord) => void
  onDelete: () => void
}) {
  const set = (patch: JsonPatch) => onChange({ ...condition, ...patch })
  return (
    <div className='space-y-3 rounded-md border p-3'>
      <div className='grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]'>
        <Field label='Condition type'>
          <Choice
            value={condition.type}
            options={ACTION_CONDITION_TYPES}
            onChange={(type) => onChange(newCondition(type))}
          />
        </Field>
        <DeleteButton label='Delete condition' onClick={onDelete} />
      </div>
      {condition.type === 'stat_compare' && (
        <div className='grid gap-3 md:grid-cols-3'>
          <Field label='Stat'>
            <Choice
              value={text(condition, 'stat', 'hp')}
              options={ACTION_STATS}
              onChange={(stat) => set({ stat })}
            />
          </Field>
          <Field label='Operator'>
            <Choice
              value={text(condition, 'operator', '>=')}
              options={ACTION_OPERATORS}
              onChange={(operator) => set({ operator })}
            />
          </Field>
          <NumberField
            label='Value'
            value={number(condition, 'value')}
            onChange={(value) => set({ value })}
          />
        </div>
      )}
      {condition.type === 'flag_required' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <Field label='Flag'>
            <Input
              value={text(condition, 'flag')}
              onChange={(event) => set({ flag: event.target.value })}
            />
          </Field>
          <BooleanField
            label='Expected'
            checked={bool(condition, 'expected', true)}
            onChange={(expected) => set({ expected })}
          />
        </div>
      )}
      {condition.type === 'resource_enough' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <Field label='Resource'>
            <Choice
              value={text(condition, 'resource', 'mp')}
              options={ACTION_RESOURCES}
              onChange={(resource) => set({ resource })}
            />
          </Field>
          <NumberField
            label='Amount'
            value={number(condition, 'amount')}
            min={0}
            onChange={(amount) => set({ amount })}
          />
        </div>
      )}
    </div>
  )
}

function EffectEditor({
  effect,
  onChange,
  onDelete,
}: {
  effect: ActionEffectRecord
  onChange: (effect: ActionEffectRecord) => void
  onDelete: () => void
}) {
  const set = (patch: JsonPatch) => onChange({ ...effect, ...patch })
  return (
    <div className='space-y-3 rounded-md border p-3'>
      <div className='grid items-end gap-3 md:grid-cols-[minmax(0,1fr)_auto]'>
        <Field label='Effect type'>
          <Choice
            value={effect.type}
            options={ACTION_EFFECT_TYPES}
            onChange={(type) => onChange(newEffect(type))}
          />
        </Field>
        <DeleteButton label='Delete effect' onClick={onDelete} />
      </div>
      {effect.type === 'damage' && (
        <div className='grid gap-3 md:grid-cols-3'>
          <RangedInteger
            label='Amount'
            value={number(effect, 'amount', 1)}
            range={ACTION_RANGES.damage}
            onChange={(amount) => set({ amount })}
          />
          <Field label='Damage type'>
            <Choice
              value={text(effect, 'damageType', 'physical')}
              options={DAMAGE_TYPES}
              onChange={(damageType) => set({ damageType })}
            />
          </Field>
          <BooleanField
            label='Attack scaling'
            checked={bool(effect, 'includeAttackScaling')}
            onChange={(includeAttackScaling) => set({ includeAttackScaling })}
          />
        </div>
      )}
      {effect.type === 'heal' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <RangedInteger
            label='Amount'
            value={number(effect, 'amount', 1)}
            range={ACTION_RANGES.heal}
            onChange={(amount) => set({ amount })}
          />
          <Field label='Resource'>
            <Choice
              value={text(effect, 'resource', 'hp')}
              options={ACTION_RESOURCES}
              onChange={(resource) => set({ resource })}
            />
          </Field>
        </div>
      )}
      {effect.type === 'resource_delta' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <Field label='Resource'>
            <Choice
              value={text(effect, 'resource', 'mp')}
              options={ACTION_RESOURCES}
              onChange={(resource) => set({ resource })}
            />
          </Field>
          <NumberField
            label='Amount'
            value={number(effect, 'amount')}
            onChange={(amount) => set({ amount })}
          />
        </div>
      )}
      {effect.type === 'set_flag' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <Field label='Flag'>
            <Input
              value={text(effect, 'flag')}
              onChange={(event) => set({ flag: event.target.value })}
            />
          </Field>
          <BooleanField
            label='Value'
            checked={bool(effect, 'value', true)}
            onChange={(value) => set({ value })}
          />
        </div>
      )}
    </div>
  )
}

type JsonPatch = Record<string, string | number | boolean>

function NestedSection({
  title,
  onAdd,
  children,
}: {
  title: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <div className='space-y-3'>
      <div className='flex items-center justify-between'>
        <Label>{title}</Label>
        <Button type='button' size='sm' variant='outline' onClick={onAdd}>
          <Plus className='size-4' /> Add
        </Button>
      </div>
      {children}
    </div>
  )
}

function Choice({
  value,
  options,
  onChange,
}: {
  value: string
  options: readonly string[]
  onChange: (value: string) => void
}) {
  const choices =
    value && !options.includes(value) ? [value, ...options] : options
  return (
    <select
      value={value}
      className='h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm'
      onChange={(event) => onChange(event.target.value)}
    >
      {choices.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  )
}

function BooleanField({
  label,
  checked,
  onChange,
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
}) {
  return (
    <label className='flex min-h-9 items-center gap-2 rounded-md border px-3 text-sm'>
      <Checkbox
        checked={checked}
        onCheckedChange={(value) => onChange(value === true)}
      />
      {label}
    </label>
  )
}

function OptionalInteger({
  label,
  value,
  min,
  max,
  disabled,
  onChange,
}: {
  label: string
  value: unknown
  min: number
  max: number
  disabled?: boolean
  onChange: (value: number | undefined) => void
}) {
  return (
    <Field label={label}>
      <Input
        type='number'
        min={min}
        max={max}
        step={1}
        disabled={disabled}
        value={typeof value === 'number' ? value : ''}
        placeholder='Optional'
        onChange={(event) =>
          onChange(
            event.target.value
              ? normalizeAbilityInteger(event.target.value, { min, max })
              : undefined
          )
        }
      />
    </Field>
  )
}

function NumberField({
  label,
  value,
  min,
  onChange,
}: {
  label: string
  value: number
  min?: number
  onChange: (value: number) => void
}) {
  return (
    <Field label={label}>
      <Input
        type='number'
        min={min}
        step={1}
        value={value}
        onChange={(event) => {
          const next = Number(event.target.value)
          onChange(
            Number.isFinite(next)
              ? Math.max(min ?? Number.MIN_SAFE_INTEGER, Math.trunc(next))
              : (min ?? 0)
          )
        }}
      />
    </Field>
  )
}

function RangedInteger({
  label,
  value,
  range,
  onChange,
}: {
  label: string
  value: number
  range: { min: number; max: number }
  onChange: (value: number) => void
}) {
  return (
    <Field label={label}>
      <Input
        type='number'
        min={range.min}
        max={range.max}
        step={1}
        value={value}
        onChange={(event) =>
          onChange(normalizeAbilityInteger(event.target.value, range))
        }
      />
    </Field>
  )
}

function DeleteButton({
  label,
  onClick,
}: {
  label: string
  onClick: () => void
}) {
  return (
    <Button
      type='button'
      size='icon'
      variant='outline'
      aria-label={label}
      onClick={onClick}
    >
      <Trash2 className='size-4' />
    </Button>
  )
}

function Empty({ children }: { children: ReactNode }) {
  return (
    <p className='rounded-md border border-dashed p-4 text-sm text-muted-foreground'>
      {children}
    </p>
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
