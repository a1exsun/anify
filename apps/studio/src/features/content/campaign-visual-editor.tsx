import { useMemo, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ArrowUpDown,
  MoreHorizontal,
  Plus,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/lib/utils'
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
import { BilingualField, BilingualRequirement } from './bilingual-field'
import {
  addCampaignCharacterPair,
  addCampaignPair,
  addCampaignTaskPair,
  deleteCampaignCharacterPair,
  deleteCampaignPair,
  deleteCampaignTaskPair,
  renameCampaignPair,
  renameCampaignTaskPair,
  updateCampaignCharacterPair,
  updateCampaignPair,
  updateCampaignTaskPair,
  type CampaignCharacterLocalizedPatch,
  type CampaignCharacterRecord,
  type CampaignCharacterSharedPatch,
  type CampaignCollection,
  type CampaignLocalizedPatch,
  type CampaignRecord,
  type CampaignSharedPatch,
  type CampaignTaskLocalizedPatch,
  type CampaignTaskRecord,
  type CampaignTaskSharedPatch,
} from './campaign-editor-model'
import { EditorTablePagination } from './editor-table-pagination'

type Props = {
  collection: CampaignCollection
  areaIds: string[]
  actions?: ReactNode
  onChange: (collection: CampaignCollection) => void
}

export function CampaignVisualEditor({
  collection,
  areaIds,
  actions,
  onChange,
}: Props) {
  const ids = useMemo(
    () => collection.zh.map((campaign) => campaign.id),
    [collection.zh]
  )
  const [selectedId, setSelectedId] = useState('')
  const [query, setQuery] = useState('')
  const [selectedRows, setSelectedRows] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(10)
  const [sort, setSort] = useState<{
    key: 'title' | 'order'
    direction: 'asc' | 'desc'
  }>({ key: 'order', direction: 'asc' })
  const [visibleColumns, setVisibleColumns] = useState({
    summary: true,
    order: true,
    characters: true,
    tasks: true,
  })
  const activeId = ids.includes(selectedId) ? selectedId : ''
  const index = collection.zh.findIndex((campaign) => campaign.id === activeId)
  const zh = index >= 0 ? collection.zh[index] : undefined
  const en = index >= 0 ? collection.en[index] : undefined
  const add = () => {
    const result = addCampaignPair(collection)
    onChange(result.collection)
    setSelectedId(result.id)
  }

  const filteredCampaigns = collection.zh
    .map((campaign, campaignIndex) => ({
      zh: campaign,
      en: collection.en[campaignIndex],
    }))
    .filter(({ zh: campaign, en: english }) => {
      const value = query.trim().toLowerCase()
      return (
        !value ||
        campaign.id.toLowerCase().includes(value) ||
        campaign.title.toLowerCase().includes(value) ||
        english.title.toLowerCase().includes(value) ||
        campaign.summary.toLowerCase().includes(value) ||
        english.summary.toLowerCase().includes(value)
      )
    })
    .sort((left, right) => {
      const comparison =
        sort.key === 'order'
          ? (left.zh.order ?? Number.MAX_SAFE_INTEGER) -
            (right.zh.order ?? Number.MAX_SAFE_INTEGER)
          : (left.en.title || left.zh.title).localeCompare(
              right.en.title || right.zh.title,
              'en'
            )
      return sort.direction === 'asc' ? comparison : -comparison
    })
  const pageCount = Math.max(1, Math.ceil(filteredCampaigns.length / pageSize))
  const currentPage = Math.min(page, pageCount)
  const pageCampaigns = filteredCampaigns.slice(
    (currentPage - 1) * pageSize,
    currentPage * pageSize
  )
  const visibleColumnCount =
    3 + Object.values(visibleColumns).filter(Boolean).length

  const toggleSort = (key: 'title' | 'order') => {
    setSort((current) => ({
      key,
      direction:
        current.key === key && current.direction === 'asc' ? 'desc' : 'asc',
    }))
  }

  const removeFromList = (campaign: CampaignRecord) => {
    onChange(deleteCampaignPair(collection, campaign.id))
    setSelectedRows((current) => current.filter((id) => id !== campaign.id))
  }

  const removeSelected = () => {
    if (selectedRows.length > 0) {
      onChange(
        selectedRows.reduce(
          (current, id) => deleteCampaignPair(current, id),
          collection
        )
      )
      setSelectedRows([])
    }
  }

  if (zh && en) {
    return (
      <div className='min-w-0 space-y-4'>
        <div className='flex flex-wrap items-center justify-between gap-3 border-b pb-4'>
          <div className='flex min-w-0 items-center gap-3'>
            <Button
              type='button'
              size='icon'
              variant='outline'
              aria-label='Back to campaigns'
              onClick={() => setSelectedId('')}
            >
              <ArrowLeft className='size-4' />
            </Button>
            <div className='min-w-0'>
              <h2 className='truncate text-xl font-semibold tracking-tight'>
                {en.title || zh.title || zh.id}
              </h2>
              <p className='truncate font-mono text-xs text-muted-foreground'>
                {zh.id}
              </p>
            </div>
          </div>
          <div className='flex flex-wrap items-center justify-end gap-2'>
            {actions}
          </div>
        </div>
        <CampaignDetails
          key={activeId}
          collection={collection}
          areaIds={areaIds}
          zh={zh}
          en={en}
          onChange={onChange}
          onSelect={setSelectedId}
        />
      </div>
    )
  }

  const pageIds = pageCampaigns.map(({ zh: campaign }) => campaign.id)
  const allVisibleSelected =
    pageIds.length > 0 && pageIds.every((id) => selectedRows.includes(id))

  return (
    <div className='flex min-h-[34rem] min-w-0 flex-col gap-5'>
      <div className='flex flex-wrap items-end justify-between gap-3'>
        <div>
          <h2 className='text-2xl font-bold tracking-tight'>Campaigns</h2>
          <p className='text-sm text-muted-foreground'>
            Manage campaign stories, preset characters, and task chains.
          </p>
        </div>
        <div className='flex flex-wrap items-center justify-end gap-2'>
          {actions}
          <Button type='button' onClick={add}>
            Add Campaign <Plus className='size-4' />
          </Button>
        </div>
      </div>

      <div className='flex flex-wrap items-center justify-between gap-3'>
        <div className='flex flex-1 flex-wrap items-center gap-2'>
          <div className='relative max-w-sm min-w-56 flex-1'>
            <Search className='pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground' />
            <Input
              value={query}
              className='ps-9 shadow-none'
              placeholder='Filter campaigns...'
              aria-label='Filter campaigns'
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(1)
              }}
            />
          </div>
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
                  ['summary', 'Summary'],
                  ['order', 'Order'],
                  ['characters', 'Characters'],
                  ['tasks', 'Tasks'],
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
                  aria-label='Select all visible campaigns'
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
                  label='Title'
                  active={sort.key === 'title'}
                  direction={sort.direction}
                  onClick={() => toggleSort('title')}
                />
              </TableHead>
              {visibleColumns.summary && <TableHead>Summary</TableHead>}
              {visibleColumns.order && (
                <TableHead className='w-24'>
                  <SortableHeader
                    label='Order'
                    active={sort.key === 'order'}
                    direction={sort.direction}
                    onClick={() => toggleSort('order')}
                  />
                </TableHead>
              )}
              {visibleColumns.characters && (
                <TableHead className='w-28'>Characters</TableHead>
              )}
              {visibleColumns.tasks && (
                <TableHead className='w-24'>Tasks</TableHead>
              )}
              <TableHead className='w-14' />
            </TableRow>
          </TableHeader>
          <TableBody>
            {pageCampaigns.length === 0 ? (
              <TableRow>
                <TableCell
                  colSpan={visibleColumnCount}
                  className='h-32 text-center text-muted-foreground'
                >
                  {collection.zh.length === 0
                    ? 'No campaigns yet.'
                    : 'No campaigns match this filter.'}
                </TableCell>
              </TableRow>
            ) : (
              pageCampaigns.map(({ zh: campaign, en: english }) => (
                <TableRow
                  key={campaign.id}
                  data-state={
                    selectedRows.includes(campaign.id) ? 'selected' : undefined
                  }
                  className='group'
                  onDoubleClick={() => setSelectedId(campaign.id)}
                >
                  <TableCell>
                    <Checkbox
                      checked={selectedRows.includes(campaign.id)}
                      aria-label={`Select campaign ${campaign.id}`}
                      onCheckedChange={(checked) =>
                        setSelectedRows((current) =>
                          checked
                            ? [...new Set([...current, campaign.id])]
                            : current.filter((id) => id !== campaign.id)
                        )
                      }
                    />
                  </TableCell>
                  <TableCell className='max-w-52'>
                    <button
                      type='button'
                      className='block max-w-full text-left font-medium hover:underline'
                      onClick={() => setSelectedId(campaign.id)}
                    >
                      <span className='block truncate'>
                        {english.title || campaign.title || campaign.id}
                      </span>
                    </button>
                  </TableCell>
                  {visibleColumns.summary && (
                    <TableCell className='max-w-80'>
                      <span className='block truncate text-muted-foreground'>
                        {english.summary || campaign.summary || 'No summary'}
                      </span>
                    </TableCell>
                  )}
                  {visibleColumns.order && (
                    <TableCell>{campaign.order ?? '—'}</TableCell>
                  )}
                  {visibleColumns.characters && (
                    <TableCell className='text-muted-foreground'>
                      {campaign.presetCharacters.length}
                    </TableCell>
                  )}
                  {visibleColumns.tasks && (
                    <TableCell className='text-muted-foreground'>
                      {campaign.tasks.length}
                    </TableCell>
                  )}
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger asChild>
                        <Button
                          type='button'
                          size='icon'
                          variant='ghost'
                          className='size-8 opacity-70 group-hover:opacity-100'
                          aria-label={`Actions for ${english.title || campaign.id}`}
                        >
                          <MoreHorizontal className='size-4' />
                        </Button>
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align='end'>
                        <DropdownMenuItem
                          onSelect={() => setSelectedId(campaign.id)}
                        >
                          Edit campaign
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant='destructive'
                          onSelect={() => removeFromList(campaign)}
                        >
                          Delete from both languages
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))
            )}
          </TableBody>
        </Table>
      </div>

      <EditorTablePagination
        page={currentPage}
        pageCount={pageCount}
        pageSize={pageSize}
        total={filteredCampaigns.length}
        onPageChange={setPage}
        onPageSizeChange={(size) => {
          setPageSize(size)
          setPage(1)
        }}
      />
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

function CampaignDetails({
  collection,
  areaIds,
  zh,
  en,
  onChange,
  onSelect,
}: Props & {
  zh: CampaignRecord
  en: CampaignRecord
  onSelect: (id: string) => void
}) {
  const [idDraft, setIdDraft] = useState(zh.id)
  const changeShared = (patch: CampaignSharedPatch) =>
    onChange(updateCampaignPair(collection, zh.id, { shared: patch }))
  const changeLocalized = (
    locale: 'zh' | 'en',
    patch: CampaignLocalizedPatch
  ) => onChange(updateCampaignPair(collection, zh.id, { [locale]: patch }))
  const commitId = () => {
    try {
      const id = idDraft.trim()
      onChange(renameCampaignPair(collection, zh.id, id))
      onSelect(id)
      setIdDraft(id)
    } catch (error) {
      setIdDraft(zh.id)
      toast.error(error instanceof Error ? error.message : 'Unable to rename.')
    }
  }
  const remove = () => {
    onChange(deleteCampaignPair(collection, zh.id))
  }

  return (
    <div className='min-w-0 space-y-4'>
      <BilingualRequirement />
      <datalist id='campaign-area-ids'>
        {areaIds.map((id) => (
          <option key={id} value={id} />
        ))}
      </datalist>
      <Card>
        <CardHeader className='flex flex-row items-center justify-between'>
          <CardTitle className='text-base'>Campaign details</CardTitle>
          <Button
            type='button'
            size='sm'
            variant='destructive'
            onClick={remove}
          >
            <Trash2 className='size-4' /> Delete
          </Button>
        </CardHeader>
        <CardContent className='space-y-5'>
          <Field label='ID' className='md:max-w-[50%]'>
            <Input
              className='font-mono'
              value={idDraft}
              onChange={(event) => setIdDraft(event.target.value)}
              onBlur={commitId}
            />
          </Field>
          <BilingualField
            label='Title'
            required
            zhValue={zh.title}
            enValue={en.title}
            onZhChange={(title) => changeLocalized('zh', { title })}
            onEnChange={(title) => changeLocalized('en', { title })}
          />
          {(
            [
              ['Summary', 'summary'],
              ['Worldview', 'worldview'],
              ['Preset story', 'presetStory'],
            ] as const
          ).map(([label, key]) => (
            <BilingualField
              key={key}
              label={label}
              required
              multiline
              zhValue={zh[key]}
              enValue={en[key]}
              onZhChange={(value) => changeLocalized('zh', { [key]: value })}
              onEnChange={(value) => changeLocalized('en', { [key]: value })}
            />
          ))}
          <div className='grid gap-4 md:grid-cols-2 xl:grid-cols-4'>
            <OptionalNumberField
              label='Order'
              value={zh.order}
              onChange={(order) => changeShared({ order })}
            />
            <CommaListField
              label='Prerequisite campaign IDs'
              value={zh.prerequisiteCampaignIds}
              placeholder='campaign-one, campaign-two'
              onChange={(prerequisiteCampaignIds) =>
                changeShared({ prerequisiteCampaignIds })
              }
              className='md:col-span-2 xl:col-span-4'
            />
          </div>
        </CardContent>
      </Card>

      <CharactersEditor
        collection={collection}
        campaignId={zh.id}
        zh={zh.presetCharacters}
        en={en.presetCharacters}
        onChange={onChange}
      />
      <TasksEditor
        collection={collection}
        campaignId={zh.id}
        zh={zh.tasks}
        en={en.tasks}
        onChange={onChange}
      />
    </div>
  )
}

function CharactersEditor({
  collection,
  campaignId,
  zh,
  en,
  onChange,
}: {
  collection: CampaignCollection
  campaignId: string
  zh: CampaignCharacterRecord[]
  en: CampaignCharacterRecord[]
  onChange: (collection: CampaignCollection) => void
}) {
  return (
    <SectionCard
      title='Preset characters'
      addLabel='Add character'
      onAdd={() => onChange(addCampaignCharacterPair(collection, campaignId))}
    >
      {zh.length === 0 ? (
        <Empty>No preset characters.</Empty>
      ) : (
        zh.map((character, index) => (
          <CharacterEditor
            key={`${character.id ?? 'character'}-${index}`}
            collection={collection}
            campaignId={campaignId}
            index={index}
            zh={character}
            en={en[index]}
            onChange={onChange}
          />
        ))
      )}
    </SectionCard>
  )
}

function CharacterEditor({
  collection,
  campaignId,
  index,
  zh,
  en,
  onChange,
}: {
  collection: CampaignCollection
  campaignId: string
  index: number
  zh: CampaignCharacterRecord
  en: CampaignCharacterRecord
  onChange: (collection: CampaignCollection) => void
}) {
  const update = (patches: {
    shared?: CampaignCharacterSharedPatch
    zh?: CampaignCharacterLocalizedPatch
    en?: CampaignCharacterLocalizedPatch
  }) =>
    onChange(
      updateCampaignCharacterPair(collection, campaignId, index, patches)
    )
  return (
    <div className='space-y-4 rounded-md border p-4'>
      <div className='grid items-end gap-4 md:grid-cols-[minmax(0,1fr)_auto]'>
        <Field label='Character ID'>
          <Input
            className='font-mono'
            value={zh.id ?? ''}
            placeholder='Optional'
            onChange={(event) =>
              update({ shared: { id: optionalText(event.target.value) } })
            }
          />
        </Field>
        <DeleteButton
          label='Delete character'
          onClick={() =>
            onChange(deleteCampaignCharacterPair(collection, campaignId, index))
          }
        />
      </div>
      <BilingualField
        label='Name'
        required
        zhValue={zh.name}
        enValue={en.name}
        onZhChange={(name) => update({ zh: { name } })}
        onEnChange={(name) => update({ en: { name } })}
      />
      <BilingualField
        label='Summary'
        required
        multiline
        zhValue={zh.summary}
        enValue={en.summary}
        onZhChange={(summary) => update({ zh: { summary } })}
        onEnChange={(summary) => update({ en: { summary } })}
      />
      <BilingualField
        label='Role'
        required={Boolean(zh.role || en.role)}
        zhValue={zh.role ?? ''}
        enValue={en.role ?? ''}
        onZhChange={(role) => update({ zh: { role: optionalText(role) } })}
        onEnChange={(role) => update({ en: { role: optionalText(role) } })}
      />
    </div>
  )
}

function TasksEditor({
  collection,
  campaignId,
  zh,
  en,
  onChange,
}: {
  collection: CampaignCollection
  campaignId: string
  zh: CampaignTaskRecord[]
  en: CampaignTaskRecord[]
  onChange: (collection: CampaignCollection) => void
}) {
  return (
    <SectionCard
      title='Campaign tasks'
      hint='Engine advances tasks when completionFlagKey becomes true; prerequisites form the task chain.'
      addLabel='Add task'
      onAdd={() => onChange(addCampaignTaskPair(collection, campaignId))}
    >
      {zh.length === 0 ? (
        <Empty>No campaign tasks.</Empty>
      ) : (
        zh.map((task, index) => (
          <TaskEditor
            key={task.id}
            collection={collection}
            campaignId={campaignId}
            zh={task}
            en={en[index]}
            onChange={onChange}
          />
        ))
      )}
    </SectionCard>
  )
}

function TaskEditor({
  collection,
  campaignId,
  zh,
  en,
  onChange,
}: {
  collection: CampaignCollection
  campaignId: string
  zh: CampaignTaskRecord
  en: CampaignTaskRecord
  onChange: (collection: CampaignCollection) => void
}) {
  const [idDraft, setIdDraft] = useState(zh.id)
  const update = (patches: {
    shared?: CampaignTaskSharedPatch
    zh?: CampaignTaskLocalizedPatch
    en?: CampaignTaskLocalizedPatch
  }) => onChange(updateCampaignTaskPair(collection, campaignId, zh.id, patches))
  const commitId = () => {
    try {
      const id = idDraft.trim()
      onChange(renameCampaignTaskPair(collection, campaignId, zh.id, id))
      setIdDraft(id)
    } catch (error) {
      setIdDraft(zh.id)
      toast.error(error instanceof Error ? error.message : 'Unable to rename.')
    }
  }
  return (
    <div className='space-y-4 rounded-md border p-4'>
      <div className='grid items-end gap-4 lg:grid-cols-2 xl:grid-cols-[1fr_1fr_1fr_auto]'>
        <Field label='Task ID'>
          <Input
            className='font-mono'
            value={idDraft}
            onChange={(event) => setIdDraft(event.target.value)}
            onBlur={commitId}
          />
        </Field>
        <Field label='Location area ID'>
          <Input
            list='campaign-area-ids'
            className='font-mono'
            value={zh.locationAreaId}
            onChange={(event) =>
              update({ shared: { locationAreaId: event.target.value } })
            }
          />
        </Field>
        <Field label='Completion flag key'>
          <Input
            className='font-mono'
            value={zh.completionFlagKey}
            onChange={(event) =>
              update({ shared: { completionFlagKey: event.target.value } })
            }
          />
        </Field>
        <DeleteButton
          label='Delete task'
          onClick={() =>
            onChange(deleteCampaignTaskPair(collection, campaignId, zh.id))
          }
        />
      </div>
      <CommaListField
        label='Prerequisite task IDs'
        value={zh.prerequisiteTaskIds}
        placeholder='task-one, task-two'
        onChange={(prerequisiteTaskIds) =>
          update({ shared: { prerequisiteTaskIds } })
        }
      />
      <BilingualField
        label='Title'
        required
        zhValue={zh.title}
        enValue={en.title}
        onZhChange={(title) => update({ zh: { title } })}
        onEnChange={(title) => update({ en: { title } })}
      />
      <BilingualField
        label='Objective'
        required
        multiline
        zhValue={zh.objective}
        enValue={en.objective}
        onZhChange={(objective) => update({ zh: { objective } })}
        onEnChange={(objective) => update({ en: { objective } })}
      />
      <BilingualField
        label='GM guidance'
        required={Boolean(zh.gmGuidance || en.gmGuidance)}
        multiline
        zhValue={zh.gmGuidance ?? ''}
        enValue={en.gmGuidance ?? ''}
        onZhChange={(gmGuidance) =>
          update({ zh: { gmGuidance: optionalText(gmGuidance) } })
        }
        onEnChange={(gmGuidance) =>
          update({ en: { gmGuidance: optionalText(gmGuidance) } })
        }
      />
    </div>
  )
}

function SectionCard({
  title,
  hint,
  addLabel,
  onAdd,
  children,
}: {
  title: string
  hint?: string
  addLabel: string
  onAdd: () => void
  children: ReactNode
}) {
  return (
    <Card>
      <CardHeader className='flex flex-row items-center justify-between'>
        <div>
          <CardTitle className='text-base'>{title}</CardTitle>
          {hint && <Hint>{hint}</Hint>}
        </div>
        <Button type='button' size='sm' variant='outline' onClick={onAdd}>
          <Plus className='size-4' /> {addLabel}
        </Button>
      </CardHeader>
      <CardContent className='space-y-4'>{children}</CardContent>
    </Card>
  )
}

function CommaListField({
  label,
  value,
  placeholder,
  className,
  onChange,
}: {
  label: string
  value?: string[]
  placeholder?: string
  className?: string
  onChange: (value: string[] | undefined) => void
}) {
  return (
    <Field label={label} className={className}>
      <Input
        className='font-mono'
        value={(value ?? []).join(', ')}
        placeholder={placeholder}
        onChange={(event) => {
          const entries = event.target.value
            .split(',')
            .map((entry) => entry.trim())
            .filter(Boolean)
          onChange(entries.length ? entries : undefined)
        }}
      />
    </Field>
  )
}

function OptionalNumberField({
  label,
  value,
  onChange,
}: {
  label: string
  value?: number
  onChange: (value: number | undefined) => void
}) {
  return (
    <Field label={label}>
      <Input
        type='number'
        value={value ?? ''}
        placeholder='Optional'
        onChange={(event) => {
          if (!event.target.value) return onChange(undefined)
          const next = Number(event.target.value)
          onChange(Number.isFinite(next) ? next : undefined)
        }}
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

function Hint({ children }: { children: ReactNode }) {
  return <p className='mt-1 text-xs text-muted-foreground'>{children}</p>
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

function optionalText(value: string): string | undefined {
  return value ? value : undefined
}
