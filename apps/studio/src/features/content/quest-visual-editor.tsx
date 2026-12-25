import { useMemo, useState, type ReactNode } from 'react'
import {
  AlertCircle,
  ArrowLeft,
  ArrowUpDown,
  CheckCircle2,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import { BilingualField, BilingualRequirement } from './bilingual-field'
import { EditorTablePagination } from './editor-table-pagination'
import {
  addCompletionConditionPair,
  addObjectivePair,
  addQuestPair,
  addRewardPair,
  COMPLETION_CONDITION_TYPES,
  CONDITION_OPERATORS,
  deleteCompletionConditionPair,
  deleteObjectivePair,
  deleteQuestPair,
  deleteRewardPair,
  normalizeQuestInteger,
  QUEST_CATEGORIES,
  QUEST_LEVEL_RANGE,
  QUEST_OBJECTIVE_TYPES,
  QUEST_REWARD_RANGE,
  QUEST_REWARD_TYPES,
  renameObjectivePair,
  renameQuestPair,
  updateCompletionConditionPair,
  updateObjectivePair,
  updateQuestPair,
  updateRewardPair,
  type CompletionConditionPatch,
  type CompletionConditionRecord,
  type ObjectiveSharedPatch,
  type QuestCollection,
  type QuestLocalizedPatch,
  type QuestObjective,
  type QuestRecord,
  type QuestReward,
  type QuestSharedPatch,
  type QuestValidationIssue,
} from './quest-editor-model'

type QuestVisualEditorProps = {
  collection: QuestCollection
  actions?: ReactNode
  validationIssues: QuestValidationIssue[]
  areaIds: string[]
  characterIds: string[]
  enemyIds: string[]
  itemIds: string[]
  equipmentIds: string[]
  abilityIds: string[]
  onChange: (collection: QuestCollection) => void
}

function stringValue(record: QuestRecord, key: string): string {
  return typeof record[key] === 'string' ? record[key] : ''
}

function numberValue(
  record: QuestRecord,
  key: string,
  fallback: number
): number {
  return typeof record[key] === 'number' ? record[key] : fallback
}

function optionalString(value: string): string | undefined {
  return value.trim() ? value.trim() : undefined
}

function stringArrayValue(record: QuestRecord, key: string): string[] {
  const value = record[key]
  return Array.isArray(value) &&
    value.every((entry) => typeof entry === 'string')
    ? value
    : []
}

function parseReferenceList(value: string): string[] | undefined {
  const entries = [
    ...new Set(
      value
        .split(/[\n,]/)
        .map((entry) => entry.trim())
        .filter(Boolean)
    ),
  ]
  return entries.length > 0 ? entries : undefined
}

function referencesForObjective(
  type: string,
  references: {
    areaIds: string[]
    characterIds: string[]
    enemyIds: string[]
    catalogIds: string[]
  }
): { ids: string[]; label: string } | null {
  if (type === 'kill') return { ids: references.enemyIds, label: 'Enemies' }
  if (type === 'collect') {
    return { ids: references.catalogIds, label: 'Items/Equipment' }
  }
  if (type === 'talk') {
    return { ids: references.characterIds, label: 'Characters' }
  }
  if (type === 'explore') return { ids: references.areaIds, label: 'Areas' }
  return null
}

function referencesForReward(
  type: string,
  references: {
    itemIds: string[]
    equipmentIds: string[]
    abilityIds: string[]
  }
): { ids: string[]; label: string } | null {
  if (type === 'item') return { ids: references.itemIds, label: 'Items' }
  if (type === 'equipment') {
    return { ids: references.equipmentIds, label: 'Equipment' }
  }
  if (type === 'skill') {
    return { ids: references.abilityIds, label: 'Grimoire' }
  }
  return null
}

export function QuestVisualEditor({
  collection,
  actions,
  validationIssues,
  areaIds,
  characterIds,
  enemyIds,
  itemIds,
  equipmentIds,
  abilityIds,
  onChange,
}: QuestVisualEditorProps) {
  const ids = useMemo(
    () => collection.zh.map((quest) => quest.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('all')
  const [selectedRows, setSelectedRows] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sort, setSort] = useState<{
    key: 'name' | 'category' | 'level'
    direction: 'asc' | 'desc'
  }>({ key: 'name', direction: 'asc' })
  const [visibleColumns, setVisibleColumns] = useState({
    description: true,
    validation: true,
    objectives: true,
    level: true,
  })
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((quest) => quest.id === activeId)
  const zhQuest = index >= 0 ? collection.zh[index] : undefined
  const enQuest = index >= 0 ? collection.en[index] : undefined
  const localizedQuests = collection.en
  const filteredIds = ids
    .filter((id, questIndex) => {
      const localizedQuest = localizedQuests[questIndex]
      const zhLocalizedQuest = collection.zh[questIndex]
      const sharedQuest = collection.zh[questIndex]
      const normalizedQuery = query.trim().toLowerCase()
      const matchesQuery =
        !normalizedQuery ||
        id.toLowerCase().includes(normalizedQuery) ||
        stringValue(localizedQuest, 'name')
          .toLowerCase()
          .includes(normalizedQuery) ||
        stringValue(localizedQuest, 'description')
          .toLowerCase()
          .includes(normalizedQuery) ||
        stringValue(zhLocalizedQuest, 'name')
          .toLowerCase()
          .includes(normalizedQuery) ||
        stringValue(zhLocalizedQuest, 'description')
          .toLowerCase()
          .includes(normalizedQuery)
      const matchesCategory =
        category === 'all' || stringValue(sharedQuest, 'category') === category
      return matchesQuery && matchesCategory
    })
    .sort((leftId, rightId) => {
      const leftIndex = ids.indexOf(leftId)
      const rightIndex = ids.indexOf(rightId)
      const leftLocalized = localizedQuests[leftIndex]
      const rightLocalized = localizedQuests[rightIndex]
      const leftShared = collection.zh[leftIndex]
      const rightShared = collection.zh[rightIndex]
      const comparison =
        sort.key === 'level'
          ? numberValue(leftShared, 'level', 1) -
            numberValue(rightShared, 'level', 1)
          : sort.key === 'category'
            ? stringValue(leftShared, 'category').localeCompare(
                stringValue(rightShared, 'category')
              )
            : stringValue(leftLocalized, 'name').localeCompare(
                stringValue(rightLocalized, 'name'),
                'en'
              )
      return sort.direction === 'asc' ? comparison : -comparison
    })
  const pageCount = Math.max(1, Math.ceil(filteredIds.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageIds = filteredIds.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )
  const errorCount = validationIssues.filter(
    (issue) => issue.severity === 'error'
  ).length
  const warningCount = validationIssues.length - errorCount
  const visibleColumnCount =
    4 + Object.values(visibleColumns).filter(Boolean).length

  const addQuest = () => {
    const result = addQuestPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  const removeQuest = (id: string) => {
    onChange(deleteQuestPair(collection, id))
    setSelectedRows((current) => current.filter((entry) => entry !== id))
  }

  const removeSelected = () => {
    if (selectedRows.length > 0) {
      const next = selectedRows.reduce(
        (current, id) => deleteQuestPair(current, id),
        collection
      )
      onChange(next)
      setSelectedRows([])
    }
  }

  const toggleSort = (key: 'name' | 'category' | 'level') => {
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }))
  }

  if (zhQuest && enQuest) {
    return (
      <div className='min-w-0 space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
          <div className='flex min-w-0 items-center gap-3'>
            <Button
              type='button'
              size='icon'
              variant='outline'
              aria-label='Back to quests'
              onClick={() => setSelectedId('')}
            >
              <ArrowLeft className='size-4' />
            </Button>
            <div className='min-w-0'>
              <h2 className='truncate text-xl font-semibold tracking-tight'>
                {stringValue(enQuest, 'name') ||
                  stringValue(zhQuest, 'name') ||
                  zhQuest.id}
              </h2>
              <p className='truncate font-mono text-xs text-muted-foreground'>
                {zhQuest.id}
              </p>
            </div>
          </div>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {actions}
          </div>
        </div>
        <BilingualRequirement />
        <QuestDetails
          key={activeId}
          collection={collection}
          validationIssues={validationIssues.filter(
            (issue) => issue.questId === activeId
          )}
          zhQuest={zhQuest}
          enQuest={enQuest}
          areaIds={areaIds}
          characterIds={characterIds}
          enemyIds={enemyIds}
          itemIds={itemIds}
          equipmentIds={equipmentIds}
          abilityIds={abilityIds}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  const allVisibleSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedRows.includes(id))

  return (
    <div className='flex min-h-[34rem] min-w-0 flex-col gap-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-2xl font-bold tracking-tight'>Quests</h2>
          <p className='text-sm text-muted-foreground'>
            Manage game quests and missions.
          </p>
        </div>
        <div className='flex flex-wrap items-center justify-end gap-2'>
          {actions}
          <Button type='button' onClick={addQuest}>
            Add Quest <Plus className='size-4' />
          </Button>
        </div>
      </div>

      {(errorCount > 0 || warningCount > 0) && (
        <ValidationSummary
          issues={validationIssues}
          title={
            errorCount > 0
              ? `${errorCount} issue${errorCount === 1 ? '' : 's'} blocking save or publish`
              : `${warningCount} suggestion${warningCount === 1 ? '' : 's'} to review`
          }
          compact
        />
      )}

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-1 flex-wrap items-center gap-2'>
          <div className='relative max-w-sm min-w-56 flex-1'>
            <Search className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
            <Input
              value={query}
              className='ps-9 shadow-none'
              placeholder='Filter quests...'
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
            />
          </div>
          <select
            aria-label='Filter quest category'
            value={category}
            className='h-9 rounded-md border bg-background px-3 text-sm shadow-none'
            onChange={(event) => {
              setCategory(event.target.value)
              setPage(1)
            }}
          >
            <option value='all'>All types</option>
            {QUEST_CATEGORIES.map((value) => (
              <option key={value} value={value}>
                {value[0].toUpperCase() + value.slice(1)}
              </option>
            ))}
          </select>
        </div>
        <div className='flex items-center gap-2'>
          {selectedRows.length > 0 && (
            <Button
              type='button'
              variant='outline'
              size='sm'
              className='text-destructive hover:text-destructive'
              onClick={removeSelected}
            >
              <Trash2 className='size-4' /> Delete {selectedRows.length}
            </Button>
          )}
          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button type='button' variant='outline' size='sm'>
                <SlidersHorizontal className='size-4' /> View
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align='end'>
              <DropdownMenuLabel>Visible columns</DropdownMenuLabel>
              {(
                [
                  ['description', 'Description'],
                  ['validation', 'Validation'],
                  ['objectives', 'Objectives'],
                  ['level', 'Level'],
                ] as const
              ).map(([key, label]) => (
                <DropdownMenuCheckboxItem
                  key={key}
                  checked={visibleColumns[key]}
                  onCheckedChange={(checked) =>
                    setVisibleColumns((current) => ({
                      ...current,
                      [key]: Boolean(checked),
                    }))
                  }
                >
                  {label}
                </DropdownMenuCheckboxItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className='overflow-x-auto rounded-lg border bg-card'>
        <Table className='min-w-[860px]'>
          <TableHeader>
            <TableRow className='hover:bg-transparent'>
              <TableHead className='w-11'>
                <Checkbox
                  checked={
                    allVisibleSelected ||
                    (pageIds.some((id) => selectedRows.includes(id)) &&
                      'indeterminate')
                  }
                  aria-label='Select all visible quests'
                  onCheckedChange={(checked) => {
                    setSelectedRows((current) =>
                      checked
                        ? [...new Set([...current, ...pageIds])]
                        : current.filter((id) => !pageIds.includes(id))
                    )
                  }}
                />
              </TableHead>
              <TableHead>
                <SortableHeader
                  label='Name'
                  active={sort.key === 'name'}
                  direction={sort.direction}
                  onClick={() => toggleSort('name')}
                />
              </TableHead>
              {visibleColumns.description && <TableHead>Description</TableHead>}
              <TableHead className='w-32'>
                <SortableHeader
                  label='Type'
                  active={sort.key === 'category'}
                  direction={sort.direction}
                  onClick={() => toggleSort('category')}
                />
              </TableHead>
              {visibleColumns.validation && (
                <TableHead className='w-36'>Validation</TableHead>
              )}
              {visibleColumns.objectives && (
                <TableHead className='w-28'>Objectives</TableHead>
              )}
              {visibleColumns.level && (
                <TableHead className='w-24'>
                  <SortableHeader
                    label='Level'
                    active={sort.key === 'level'}
                    direction={sort.direction}
                    onClick={() => toggleSort('level')}
                  />
                </TableHead>
              )}
              <TableHead className='w-14' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {filteredIds.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={visibleColumnCount}
                  className='h-32 text-center text-muted-foreground'
                >
                  {ids.length === 0
                    ? 'No quests yet. Add the first bilingual quest.'
                    : 'No quests match these filters.'}
                </TableCell>
              </TableRow>
            ) : (
              pageIds.map((id) => {
                const questIndex = ids.indexOf(id)
                const quest = localizedQuests[questIndex]
                const sharedQuest = collection.zh[questIndex]
                const questCategory =
                  stringValue(sharedQuest, 'category') || 'side'
                const isSelected = selectedRows.includes(id)
                const questIssues = validationIssues.filter(
                  (issue) => issue.questId === id
                )
                const questErrors = questIssues.filter(
                  (issue) => issue.severity === 'error'
                ).length
                return (
                  <TableRow
                    key={id}
                    data-state={isSelected ? 'selected' : undefined}
                    className='group'
                    onDoubleClick={() => setSelectedId(id)}
                  >
                    <TableCell>
                      <Checkbox
                        checked={isSelected}
                        aria-label={`Select quest ${id}`}
                        onCheckedChange={(checked) =>
                          setSelectedRows((current) =>
                            checked
                              ? [...new Set([...current, id])]
                              : current.filter((entry) => entry !== id)
                          )
                        }
                      />
                    </TableCell>
                    <TableCell className='max-w-52'>
                      <button
                        type='button'
                        className='block max-w-full text-left font-medium hover:underline'
                        onClick={() => setSelectedId(id)}
                      >
                        <span className='block truncate'>
                          {stringValue(quest, 'name') || id}
                        </span>
                      </button>
                    </TableCell>
                    {visibleColumns.description && (
                      <TableCell className='max-w-80'>
                        <span className='block truncate text-muted-foreground'>
                          {stringValue(quest, 'description') ||
                            'No description'}
                        </span>
                      </TableCell>
                    )}
                    <TableCell>
                      <Badge
                        variant='outline'
                        className={cn(
                          'capitalize',
                          questCategory === 'main' &&
                            'border-violet-200 bg-violet-50 text-violet-700 dark:border-violet-900 dark:bg-violet-950/40 dark:text-violet-300',
                          questCategory === 'side' &&
                            'border-blue-200 bg-blue-50 text-blue-700 dark:border-blue-900 dark:bg-blue-950/40 dark:text-blue-300',
                          questCategory === 'daily' &&
                            'border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                        )}
                      >
                        {questCategory}
                      </Badge>
                    </TableCell>
                    {visibleColumns.validation && (
                      <TableCell>
                        {questErrors > 0 ? (
                          <Badge
                            variant='outline'
                            className='border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
                          >
                            <AlertCircle className='size-3.5' /> {questErrors}{' '}
                            errors
                          </Badge>
                        ) : questIssues.length > 0 ? (
                          <Badge
                            variant='outline'
                            className='border-amber-200 bg-amber-50 text-amber-700 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300'
                          >
                            {questIssues.length} warnings
                          </Badge>
                        ) : (
                          <Badge
                            variant='outline'
                            className='border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300'
                          >
                            <CheckCircle2 className='size-3.5' /> Ready
                          </Badge>
                        )}
                      </TableCell>
                    )}
                    {visibleColumns.objectives && (
                      <TableCell className='text-muted-foreground'>
                        {sharedQuest.objectives.length}
                      </TableCell>
                    )}
                    {visibleColumns.level && (
                      <TableCell>
                        Lv. {numberValue(sharedQuest, 'level', 1)}
                      </TableCell>
                    )}
                    <TableCell>
                      <DropdownMenu>
                        <DropdownMenuTrigger asChild>
                          <Button
                            type='button'
                            size='icon'
                            variant='ghost'
                            aria-label={`Quest actions for ${id}`}
                            className='size-8 opacity-70 group-hover:opacity-100'
                          >
                            <MoreHorizontal className='size-4' />
                          </Button>
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align='end'>
                          <DropdownMenuItem onSelect={() => setSelectedId(id)}>
                            Edit quest
                          </DropdownMenuItem>
                          <DropdownMenuSeparator />
                          <DropdownMenuItem
                            variant='destructive'
                            onSelect={() => removeQuest(id)}
                          >
                            Delete from both languages
                          </DropdownMenuItem>
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
      </div>

      <EditorTablePagination
        page={currentPage}
        pageCount={pageCount}
        pageSize={pageSize}
        total={filteredIds.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setPage(1)
        }}
      />
    </div>
  )
}

function QuestDetails({
  collection,
  validationIssues,
  zhQuest,
  enQuest,
  areaIds,
  characterIds,
  enemyIds,
  itemIds,
  equipmentIds,
  abilityIds,
  onChange,
  onSelect,
}: QuestVisualEditorProps & {
  zhQuest: QuestRecord
  enQuest: QuestRecord
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zhQuest.id)
  const catalogIds = [...new Set([...itemIds, ...equipmentIds])].sort()
  const questIds = collection.zh.map((quest) => quest.id)
  const changeShared = (patch: QuestSharedPatch) =>
    onChange(updateQuestPair(collection, zhQuest.id, { shared: patch }))
  const changeLocalized = (locale: 'zh' | 'en', patch: QuestLocalizedPatch) =>
    onChange(updateQuestPair(collection, zhQuest.id, { [locale]: patch }))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameQuestPair(collection, zhQuest.id, nextId))
      onSelect(nextId)
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(zhQuest.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename quest.'
      )
    }
  }

  const remove = () => {
    onChange(deleteQuestPair(collection, zhQuest.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <ReferenceList id='quest-area-ids' values={areaIds} />
      <ReferenceList id='quest-character-ids' values={characterIds} />
      <ReferenceList id='quest-enemy-ids' values={enemyIds} />
      <ReferenceList id='quest-quest-ids' values={questIds} />

      {validationIssues.length > 0 && (
        <ValidationSummary
          issues={validationIssues}
          title='Complete these Quest fields before saving'
        />
      )}

      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Quest details</CardTitle>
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
          <Field label='ID' className='md:max-w-[50%]'>
            <Input
              value={idDraft}
              className='font-mono'
              onChange={(event) => setIdDraft(event.target.value)}
              onBlur={commitId}
              onKeyDown={(event) => {
                if (event.key === 'Enter') event.currentTarget.blur()
                if (event.key === 'Escape') {
                  setIdDraft(zhQuest.id)
                  event.currentTarget.blur()
                }
              }}
            />
          </Field>
          <BilingualField
            label='Name'
            required
            zhValue={stringValue(zhQuest, 'name')}
            enValue={stringValue(enQuest, 'name')}
            zhPlaceholder='例如：猎狼'
            enPlaceholder='For example: Wolf Hunt'
            onZhChange={(name) => changeLocalized('zh', { name })}
            onEnChange={(name) => changeLocalized('en', { name })}
          />
          <BilingualField
            label='Description'
            required
            multiline
            minHeightClassName='min-h-28'
            zhValue={stringValue(zhQuest, 'description')}
            enValue={stringValue(enQuest, 'description')}
            zhPlaceholder='描述任务目标和背景。'
            enPlaceholder='Describe the quest goal and context.'
            onZhChange={(description) => changeLocalized('zh', { description })}
            onEnChange={(description) => changeLocalized('en', { description })}
          />
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <Field label='Category'>
              <Choice
                value={stringValue(zhQuest, 'category') || 'side'}
                options={QUEST_CATEGORIES}
                onChange={(category) => changeShared({ category })}
              />
            </Field>
            <Field label='Level'>
              <Input
                type='number'
                min={QUEST_LEVEL_RANGE.min}
                max={QUEST_LEVEL_RANGE.max}
                step={1}
                value={numberValue(zhQuest, 'level', 1)}
                onChange={(event) =>
                  changeShared({
                    level: normalizeQuestInteger(
                      event.target.value,
                      QUEST_LEVEL_RANGE
                    ),
                  })
                }
              />
            </Field>
            <ReferenceField
              label='Giver character ID'
              value={stringValue(zhQuest, 'giver')}
              list='quest-character-ids'
              values={characterIds}
              source='Characters'
              onChange={(giver) =>
                changeShared({ giver: optionalString(giver) })
              }
            />
            <ReferenceField
              label='Location area ID'
              value={stringValue(zhQuest, 'location')}
              list='quest-area-ids'
              values={areaIds}
              source='Areas'
              onChange={(location) =>
                changeShared({ location: optionalString(location) })
              }
            />
            <ReferenceField
              label='Next quest ID'
              value={stringValue(zhQuest, 'nextQuest')}
              list='quest-quest-ids'
              values={questIds}
              source='Quests'
              onChange={(nextQuest) =>
                changeShared({ nextQuest: optionalString(nextQuest) })
              }
            />
            <Field label='Prerequisite quest IDs' className='md:col-span-2'>
              <Textarea
                value={stringArrayValue(zhQuest, 'prerequisites').join('\n')}
                className='min-h-24 font-mono text-xs'
                placeholder='one Quest ID per line'
                onChange={(event) =>
                  changeShared({
                    prerequisites: parseReferenceList(event.target.value),
                  })
                }
              />
              {stringArrayValue(zhQuest, 'prerequisites').some(
                (id) => !questIds.includes(id)
              ) && (
                <p className='text-xs text-destructive'>
                  One or more IDs are missing from Quests.
                </p>
              )}
            </Field>
          </div>
        </CardContent>
      </Card>

      <ObjectivesSection
        collection={collection}
        quest={zhQuest}
        enQuest={enQuest}
        references={{ areaIds, characterIds, enemyIds, catalogIds }}
        onChange={onChange}
      />
      <RewardsSection
        collection={collection}
        quest={zhQuest}
        references={{ itemIds, equipmentIds, abilityIds }}
        onChange={onChange}
      />
      <CompletionConditionsSection
        collection={collection}
        quest={zhQuest}
        references={{ areaIds, enemyIds, catalogIds }}
        onChange={onChange}
      />
    </div>
  )
}

function ObjectivesSection({
  collection,
  quest,
  enQuest,
  references,
  onChange,
}: {
  collection: QuestCollection
  quest: QuestRecord
  enQuest: QuestRecord
  references: {
    areaIds: string[]
    characterIds: string[]
    enemyIds: string[]
    catalogIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <CardTitle className='text-base'>Objectives</CardTitle>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() => onChange(addObjectivePair(collection, quest.id))}
        >
          <Plus className='size-4' /> Add objective
        </Button>
      </CardHeader>
      <CardContent className='space-y-4'>
        {quest.objectives.length === 0 ? (
          <EmptyState>No objectives.</EmptyState>
        ) : (
          quest.objectives.map((objective, index) => (
            <ObjectiveEditor
              key={`${objective.id}:${index}`}
              collection={collection}
              questId={quest.id}
              objective={objective}
              enObjective={enQuest.objectives[index]}
              index={index}
              references={references}
              onChange={onChange}
            />
          ))
        )}
      </CardContent>
    </Card>
  )
}

function ObjectiveEditor({
  collection,
  questId,
  objective,
  enObjective,
  index,
  references,
  onChange,
}: {
  collection: QuestCollection
  questId: string
  objective: QuestObjective
  enObjective: QuestObjective
  index: number
  references: {
    areaIds: string[]
    characterIds: string[]
    enemyIds: string[]
    catalogIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  const [idDraft, setIdDraft] = useState(objective.id)
  const target = typeof objective.target === 'string' ? objective.target : ''
  const targetReference = referencesForObjective(objective.type, references)
  const listId = `quest-${questId}-objective-${index}-targets`
  const change = (patches: {
    shared?: ObjectiveSharedPatch
    zhDescription?: string
    enDescription?: string
  }) => onChange(updateObjectivePair(collection, questId, index, patches))

  const commitId = () => {
    try {
      const nextId = idDraft.trim()
      onChange(renameObjectivePair(collection, questId, index, nextId))
      setIdDraft(nextId)
    } catch (error) {
      setIdDraft(objective.id)
      toast.error(
        error instanceof Error ? error.message : 'Unable to rename objective.'
      )
    }
  }

  return (
    <div className='space-y-4 rounded-md border p-4'>
      {targetReference && (
        <ReferenceList id={listId} values={targetReference.ids} />
      )}
      <div className='grid items-end gap-3 md:grid-cols-2 xl:grid-cols-[minmax(0,1fr)_180px_minmax(0,1fr)_130px_auto]'>
        <Field label='Objective ID'>
          <Input
            value={idDraft}
            className='font-mono'
            onChange={(event) => setIdDraft(event.target.value)}
            onBlur={commitId}
          />
        </Field>
        <Field label='Type'>
          <Choice
            value={objective.type}
            options={QUEST_OBJECTIVE_TYPES}
            onChange={(type) => change({ shared: { type } })}
          />
        </Field>
        <ReferenceField
          label='Target ID'
          value={target}
          list={targetReference ? listId : undefined}
          values={targetReference?.ids ?? []}
          source={targetReference?.label}
          checkReference={Boolean(targetReference)}
          onChange={(value) =>
            change({ shared: { target: optionalString(value) } })
          }
        />
        <Field label='Count'>
          <Input
            type='number'
            min={1}
            step={1}
            value={objective.count}
            onChange={(event) =>
              change({
                shared: {
                  count: normalizeQuestInteger(event.target.value, {
                    min: 1,
                    max: Number.MAX_SAFE_INTEGER,
                  }),
                },
              })
            }
          />
        </Field>
        <Button
          type='button'
          size='icon'
          variant='outline'
          aria-label={`Delete objective ${objective.id}`}
          onClick={() =>
            onChange(deleteObjectivePair(collection, questId, index))
          }
        >
          <Trash2 className='size-4' />
        </Button>
      </div>
      <BilingualField
        label='Objective description'
        required
        multiline
        minHeightClassName='min-h-20'
        zhValue={objective.description}
        enValue={enObjective.description}
        zhPlaceholder='描述中文目标。'
        enPlaceholder='Describe the objective in English.'
        onZhChange={(description) => change({ zhDescription: description })}
        onEnChange={(description) => change({ enDescription: description })}
      />
    </div>
  )
}

function RewardsSection({
  collection,
  quest,
  references,
  onChange,
}: {
  collection: QuestCollection
  quest: QuestRecord
  references: {
    itemIds: string[]
    equipmentIds: string[]
    abilityIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <CardTitle className='text-base'>Rewards</CardTitle>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() => onChange(addRewardPair(collection, quest.id))}
        >
          <Plus className='size-4' /> Add reward
        </Button>
      </CardHeader>
      <CardContent className='space-y-3'>
        {quest.rewards.length === 0 ? (
          <EmptyState>No rewards.</EmptyState>
        ) : (
          quest.rewards.map((reward, index) => (
            <RewardEditor
              key={index}
              collection={collection}
              questId={quest.id}
              reward={reward}
              index={index}
              references={references}
              onChange={onChange}
            />
          ))
        )}
      </CardContent>
    </Card>
  )
}

function RewardEditor({
  collection,
  questId,
  reward,
  index,
  references,
  onChange,
}: {
  collection: QuestCollection
  questId: string
  reward: QuestReward
  index: number
  references: {
    itemIds: string[]
    equipmentIds: string[]
    abilityIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  const reference = referencesForReward(reward.type, references)
  const rewardId = typeof reward.id === 'string' ? reward.id : ''
  const listId = `quest-${questId}-reward-${index}-ids`
  const change = (
    patch: Partial<{ type: string; id: string | undefined; amount: number }>
  ) => onChange(updateRewardPair(collection, questId, index, patch))

  return (
    <div className='grid items-end gap-3 rounded-md border p-3 md:grid-cols-[180px_minmax(0,1fr)_160px_auto]'>
      {reference && <ReferenceList id={listId} values={reference.ids} />}
      <Field label='Type'>
        <Choice
          value={reward.type}
          options={QUEST_REWARD_TYPES}
          onChange={(type) =>
            change({
              type,
              id: ['item', 'equipment', 'skill'].includes(type)
                ? rewardId || undefined
                : undefined,
            })
          }
        />
      </Field>
      <ReferenceField
        label='Reward ID'
        value={rewardId}
        list={reference ? listId : undefined}
        values={reference?.ids ?? []}
        source={reference?.label}
        checkReference={Boolean(reference)}
        disabled={!reference}
        placeholder={reference ? `${reference.label} ID` : 'Not used'}
        onChange={(id) => change({ id: optionalString(id) })}
      />
      <Field label='Amount'>
        <Input
          type='number'
          min={QUEST_REWARD_RANGE.min}
          max={QUEST_REWARD_RANGE.max}
          step={1}
          value={reward.amount}
          onChange={(event) =>
            change({
              amount: normalizeQuestInteger(
                event.target.value,
                QUEST_REWARD_RANGE
              ),
            })
          }
        />
      </Field>
      <Button
        type='button'
        size='icon'
        variant='outline'
        aria-label={`Delete reward ${index + 1}`}
        onClick={() => onChange(deleteRewardPair(collection, questId, index))}
      >
        <Trash2 className='size-4' />
      </Button>
    </div>
  )
}

function CompletionConditionsSection({
  collection,
  quest,
  references,
  onChange,
}: {
  collection: QuestCollection
  quest: QuestRecord
  references: {
    areaIds: string[]
    enemyIds: string[]
    catalogIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  const conditions = quest.completionConditions ?? []

  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <CardTitle className='text-base'>Completion conditions</CardTitle>
        <Button
          type='button'
          size='sm'
          variant='outline'
          onClick={() =>
            onChange(addCompletionConditionPair(collection, quest.id))
          }
        >
          <Plus className='size-4' /> Add condition
        </Button>
      </CardHeader>
      <CardContent className='space-y-3'>
        {conditions.length === 0 ? (
          <EmptyState>No extra completion conditions.</EmptyState>
        ) : (
          conditions.map((condition, index) => (
            <CompletionConditionEditor
              key={index}
              collection={collection}
              questId={quest.id}
              condition={condition}
              index={index}
              references={references}
              onChange={onChange}
            />
          ))
        )}
      </CardContent>
    </Card>
  )
}

function CompletionConditionEditor({
  collection,
  questId,
  condition,
  index,
  references,
  onChange,
}: {
  collection: QuestCollection
  questId: string
  condition: CompletionConditionRecord
  index: number
  references: {
    areaIds: string[]
    enemyIds: string[]
    catalogIds: string[]
  }
  onChange: (collection: QuestCollection) => void
}) {
  const reference =
    condition.type === 'item_acquired'
      ? { ids: references.catalogIds, label: 'Items/Equipment' }
      : condition.type === 'enemy_defeated'
        ? { ids: references.enemyIds, label: 'Enemies' }
        : condition.type === 'adventure_completed'
          ? { ids: references.areaIds, label: 'Areas' }
          : null
  const listId = `quest-${questId}-condition-${index}-targets`
  const change = (patch: CompletionConditionPatch) =>
    onChange(updateCompletionConditionPair(collection, questId, index, patch))
  const numericValue = (key: 'value' | 'count', fallback: number) =>
    typeof condition[key] === 'number' ? condition[key] : fallback

  return (
    <div className='space-y-3 rounded-md border p-3'>
      {reference && <ReferenceList id={listId} values={reference.ids} />}
      <div className='grid items-end gap-3 md:grid-cols-2 xl:grid-cols-[220px_minmax(0,1fr)_auto]'>
        <Field label='Type'>
          <Choice
            value={condition.type}
            options={COMPLETION_CONDITION_TYPES}
            onChange={(type) =>
              change({
                type,
                operator: undefined,
                value: undefined,
                count: undefined,
              })
            }
          />
        </Field>
        <ReferenceField
          label='Target'
          value={condition.target}
          list={reference ? listId : undefined}
          values={reference?.ids ?? []}
          source={reference?.label}
          checkReference={Boolean(reference)}
          onChange={(target) => change({ target })}
        />
        <Button
          type='button'
          size='icon'
          variant='outline'
          aria-label={`Delete completion condition ${index + 1}`}
          onClick={() =>
            onChange(deleteCompletionConditionPair(collection, questId, index))
          }
        >
          <Trash2 className='size-4' />
        </Button>
      </div>
      {condition.type === 'stat_condition' && (
        <div className='grid gap-3 md:grid-cols-2'>
          <Field label='Operator'>
            <Choice
              value={
                typeof condition.operator === 'string'
                  ? condition.operator
                  : '>='
              }
              options={CONDITION_OPERATORS}
              onChange={(operator) => change({ operator })}
            />
          </Field>
          <Field label='Value'>
            <Input
              type='number'
              step={1}
              value={numericValue('value', 0)}
              onChange={(event) =>
                change({
                  value: normalizeQuestInteger(event.target.value, {
                    min: Number.MIN_SAFE_INTEGER,
                    max: Number.MAX_SAFE_INTEGER,
                  }),
                })
              }
            />
          </Field>
        </div>
      )}
      {(condition.type === 'item_acquired' ||
        condition.type === 'enemy_defeated') && (
        <Field label='Count' className='max-w-52'>
          <Input
            type='number'
            min={1}
            step={1}
            value={numericValue('count', 1)}
            onChange={(event) =>
              change({
                count: normalizeQuestInteger(event.target.value, {
                  min: 1,
                  max: Number.MAX_SAFE_INTEGER,
                }),
              })
            }
          />
        </Field>
      )}
    </div>
  )
}

function SortableHeader({
  label,
  active,
  direction,
  onClick,
}: {
  label: string
  active: boolean
  direction: 'asc' | 'desc'
  onClick: () => void
}) {
  return (
    <button
      type='button'
      className='flex items-center gap-1.5 font-medium hover:text-foreground'
      aria-label={`Sort ${label} ${
        active && direction === 'asc' ? 'descending' : 'ascending'
      }`}
      onClick={onClick}
    >
      {label}
      <ArrowUpDown
        className={cn('size-3.5', active ? 'opacity-100' : 'opacity-45')}
      />
    </button>
  )
}

function ValidationSummary({
  issues,
  title,
  compact = false,
}: {
  issues: QuestValidationIssue[]
  title: string
  compact?: boolean
}) {
  const errors = issues.filter((issue) => issue.severity === 'error')
  const warnings = issues.filter((issue) => issue.severity === 'warning')
  const visibleIssues = compact ? issues.slice(0, 3) : issues.slice(0, 8)
  const hasErrors = errors.length > 0

  return (
    <div
      role={hasErrors ? 'alert' : 'status'}
      className={cn(
        'rounded-md border px-4 py-3',
        hasErrors
          ? 'border-red-200 bg-red-50 text-red-950 dark:border-red-900 dark:bg-red-950/30 dark:text-red-100'
          : 'border-amber-200 bg-amber-50 text-amber-950 dark:border-amber-900 dark:bg-amber-950/30 dark:text-amber-100'
      )}
    >
      <div className='flex items-start gap-3'>
        <AlertCircle
          className={cn(
            'mt-0.5 size-4 shrink-0',
            hasErrors ? 'text-red-600' : 'text-amber-600'
          )}
        />
        <div className='min-w-0 flex-1'>
          <p className='text-sm font-medium'>{title}</p>
          <ul className='mt-1 space-y-1 text-xs opacity-90'>
            {visibleIssues.map((issue, index) => (
              <li key={`${issue.questId}:${issue.path}:${index}`}>
                <span className='font-mono'>{issue.questId}</span> ·{' '}
                {issue.message}
              </li>
            ))}
          </ul>
          {issues.length > visibleIssues.length && (
            <p className='mt-2 text-xs opacity-75'>
              {issues.length - visibleIssues.length} more issue
              {issues.length - visibleIssues.length === 1 ? '' : 's'}. Open the
              related Quest to review.
            </p>
          )}
          {hasErrors && warnings.length > 0 && (
            <p className='mt-2 text-xs opacity-75'>
              {warnings.length} additional non-blocking suggestion
              {warnings.length === 1 ? '' : 's'}.
            </p>
          )}
        </div>
      </div>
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
  const choices = options.includes(value) ? options : [value, ...options]
  return (
    <select
      value={value}
      className='h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50'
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

function ReferenceList({ id, values }: { id: string; values: string[] }) {
  return (
    <datalist id={id}>
      {values.map((value) => (
        <option key={value} value={value} />
      ))}
    </datalist>
  )
}

function ReferenceField({
  label,
  value,
  list,
  values,
  source,
  checkReference = true,
  disabled,
  placeholder,
  onChange,
}: {
  label: string
  value: string
  list?: string
  values: string[]
  source?: string
  checkReference?: boolean
  disabled?: boolean
  placeholder?: string
  onChange: (value: string) => void
}) {
  return (
    <Field label={label}>
      <Input
        list={list}
        value={value}
        disabled={disabled}
        placeholder={placeholder}
        className='font-mono'
        onChange={(event) => onChange(event.target.value)}
      />
      {checkReference && value && !values.includes(value) && (
        <p className='text-xs text-destructive'>
          Missing from {source ?? 'referenced content'}.
        </p>
      )}
    </Field>
  )
}

function EmptyState({ children }: { children: ReactNode }) {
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
