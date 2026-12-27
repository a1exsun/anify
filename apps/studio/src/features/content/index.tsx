import { useMemo, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { checkWorld, languageIssues } from '@anify/module-contract/check'
import { CloudUpload, History, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useWorld } from '@/context/world-context'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { useUnsavedChangesDialog } from '@/hooks/use-unsaved-changes-dialog'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ConfirmDialog } from '@/components/confirm-dialog'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { QueryError } from '@/components/query-error'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import { useStudioSession } from '@/features/admin/session'
import type { World } from '@/features/worlds/data/schema'
import { parseAreaCollection, type AreaCollection } from './area-editor-model'
import { AreaVisualEditor } from './area-visual-editor'
import {
  parseCampaignCollection,
  type CampaignCollection,
} from './campaign-editor-model'
import { CampaignVisualEditor } from './campaign-visual-editor'
import {
  parseCharacterCollection,
  type CharacterCollection,
} from './character-editor-model'
import { CharacterVisualEditor } from './character-visual-editor'
import { isJsonObject } from './editor-values'
import {
  parseEnemyCollection,
  type EnemyCollection,
} from './enemy-editor-model'
import { EnemyVisualEditor } from './enemy-visual-editor'
import { lostReferences } from './entry-references'
import {
  parseEquipmentCollection,
  type EquipmentCollection,
} from './equipment-editor-model'
import { EquipmentVisualEditor } from './equipment-visual-editor'
import {
  parseRealmCollection,
  parseRegionCollection,
  type RealmCollection,
  type RegionCollection,
} from './geography-editor-model'
import {
  RealmVisualEditor,
  RegionVisualEditor,
} from './geography-visual-editors'
import {
  parseAbilityCollection,
  type AbilityCollection,
} from './grimoire-editor-model'
import { GrimoireVisualEditor } from './grimoire-visual-editor'
import {
  isRevisionConflict,
  useRestoreMutation,
  useRevisionsQuery,
  useSaveWorldSourceMutation,
  useSubmitWorldMutation,
  useWorldSourceQuery,
} from './hooks'
import { issueText, sectionTitle } from './issue-text'
import { parseItemCollection, type ItemCollection } from './item-editor-model'
import { ItemsVisualEditor } from './items-visual-editor'
import {
  parseOutfitCollection,
  type OutfitCollection,
} from './outfit-editor-model'
import { OutfitVisualEditor } from './outfit-visual-editor'
import {
  parseQuestCollection,
  validateQuestCollection,
  type QuestCollection,
} from './quest-editor-model'
import { QuestVisualEditor } from './quest-visual-editor'
import {
  parseStarterKitPair,
  type StarterKitRecord,
} from './starter-kit-editor-model'
import { StarterKitVisualEditor } from './starter-kit-visual-editor'
import type {
  JsonValue,
  StudioLocale,
  WorldSourceResponse,
  WorldSource,
} from './types'
import { EntryReferences } from './use-delete-entries'
import {
  parseWorldPair,
  submissionNotice,
  type WorldPair,
} from './world-editor-model'
import { WorldVisualEditor } from './world-visual-editor'

const LEAVING_NOTICE = 'Leaving this page will discard your unsaved edits.'

const METADATA_ORDER = [
  'world',
  'areas',
  'characters',
  'outfits',
  'starterKit',
  'equipment',
  'items',
  'quests',
  'enemies',
  'grimoire',
  'realms',
  'regions',
] as const

type Dimension = {
  id: string
  label: string
  read: (source: WorldSource, locale: StudioLocale) => JsonValue
  write: (source: WorldSource, locale: StudioLocale, value: JsonValue) => void
}

function dimensionsFor(): Dimension[] {
  const dimensions: Dimension[] = METADATA_ORDER.map((key) => ({
    id: `metadata:${key}`,
    label: sectionTitle(key),
    read: (snapshot, locale) => snapshot.locales[locale].metadata[key] ?? null,
    write: (snapshot, locale, value) => {
      snapshot.locales[locale].metadata[key] = value
    },
  }))

  dimensions.push({
    id: 'campaigns',
    label: sectionTitle('campaigns'),
    read: (snapshot, locale) => snapshot.locales[locale].campaigns,
    write: (snapshot, locale, value) => {
      snapshot.locales[locale].campaigns = value as JsonValue[]
    },
  })
  return dimensions
}

function formatJson(value: JsonValue): string {
  return JSON.stringify(value, null, 2)
}

function catalogIds(source: WorldSource): string[] {
  const ids = new Set<string>()
  for (const dimension of ['items', 'equipment'] as const) {
    const value = source.locales.zh.metadata[dimension]
    if (!Array.isArray(value)) continue
    for (const entry of value) {
      if (isJsonObject(entry) && typeof entry.id === 'string') {
        ids.add(entry.id)
      }
    }
  }
  return [...ids].sort()
}

function metadataIds(source: WorldSource, dimension: string): string[] {
  const value = source.locales.zh.metadata[dimension]
  if (!Array.isArray(value)) return []
  return value
    .flatMap((entry) =>
      isJsonObject(entry) && typeof entry.id === 'string' ? [entry.id] : []
    )
    .sort()
}

export function WorldContent() {
  const { activeWorldId } = useWorld()
  const href = useLocation({ select: (location) => location.href })
  const requestedDimensionId = useMemo(() => {
    const query = href.split('?')[1] ?? ''
    return new URLSearchParams(query).get('dimension') ?? ''
  }, [href])
  const dimensions = useMemo(() => dimensionsFor(), [])
  const dimension = dimensions.find(
    (candidate) => candidate.id === requestedDimensionId
  )

  return (
    <>
      <Header fixed>
        <Search />
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-1 flex-col gap-5 pt-2'>
        {!dimension ? (
          <div>
            <h1 className='text-2xl font-bold'>World Content</h1>
            <p className='text-muted-foreground'>
              This section does not exist. Choose one from the menu.
            </p>
          </div>
        ) : !activeWorldId ? (
          <div>
            <h1 className='text-2xl font-bold'>World Content</h1>
            <p className='text-muted-foreground'>
              Create or select a world first.
            </p>
          </div>
        ) : (
          <DimensionContent key={dimension.id} dimension={dimension} />
        )}
      </Main>
    </>
  )
}

function DimensionContent({ dimension }: { dimension: Dimension }) {
  const { worlds, activeWorldId, setActiveWorldId } = useWorld()
  const sourceQuery = useWorldSourceQuery(activeWorldId)
  const latest = sourceQuery.data
  const [dirty, setDirty] = useState(false)
  const [edited, setEdited] = useState(latest)
  // Another revision than the one on screen starts the editor again.
  const [loads, setLoads] = useState(0)
  // Unsaved edits belong to the revision they started from, so newer data waits until they are saved or given up.
  if (!dirty && edited !== latest) {
    setEdited(latest)
    if (edited?.baseRevision !== latest?.baseRevision) setLoads(loads + 1)
  }
  const response = dirty ? edited : latest
  const worldId = response?.source.worldId
  const switchedWorld = dirty && worldId !== activeWorldId
  const outdated =
    dirty &&
    !switchedWorld &&
    latest !== undefined &&
    latest.baseRevision !== response?.baseRevision
  const unsavedChangesDialog = useUnsavedChangesDialog(dirty, LEAVING_NOTICE)

  return (
    <>
      {sourceQuery.isLoading && (
        <p className='text-muted-foreground'>Loading world source…</p>
      )}
      <QueryError query={sourceQuery} />
      {response && (
        <DimensionWorkspace
          key={`${worldId}:${loads}`}
          activeWorld={worlds.find((world) => world.id === worldId)}
          dimension={dimension}
          response={response}
          refetch={sourceQuery.refetch}
          dirty={dirty}
          setDirty={setDirty}
          onSaved={(revision) => {
            setEdited({ ...response, baseRevision: revision })
            setDirty(false)
          }}
          outdated={outdated}
        />
      )}
      {unsavedChangesDialog}
      <ConfirmDialog
        open={switchedWorld}
        onOpenChange={(open) => {
          if (!open && worldId) setActiveWorldId(worldId)
        }}
        title='Discard unsaved changes?'
        desc={LEAVING_NOTICE}
        confirmText='Discard and switch'
        destructive
        handleConfirm={() => setDirty(false)}
      />
    </>
  )
}

function DimensionWorkspace({
  activeWorld,
  dimension,
  response,
  refetch,
  dirty,
  setDirty,
  onSaved,
  outdated,
}: {
  activeWorld: World | undefined
  dimension: Dimension
  response: WorldSourceResponse
  refetch: () => Promise<unknown>
  dirty: boolean
  setDirty: (dirty: boolean) => void
  onSaved: (revision: number) => void
  outdated: boolean
}) {
  const [zhText, setZhText] = useState(() =>
    formatJson(dimension.read(response.source, 'zh'))
  )
  const [enText, setEnText] = useState(() =>
    formatJson(dimension.read(response.source, 'en'))
  )
  const [author, setAuthor] = useState(response.source.author)
  const isAreasDimension = dimension.id === 'metadata:areas'
  const isWorldDimension = dimension.id === 'metadata:world'
  const isItemsDimension = dimension.id === 'metadata:items'
  const isEquipmentDimension = dimension.id === 'metadata:equipment'
  const isCharactersDimension = dimension.id === 'metadata:characters'
  const isOutfitsDimension = dimension.id === 'metadata:outfits'
  const isStarterKitDimension = dimension.id === 'metadata:starterKit'
  const isEnemiesDimension = dimension.id === 'metadata:enemies'
  const isQuestsDimension = dimension.id === 'metadata:quests'
  const isGrimoireDimension = dimension.id === 'metadata:grimoire'
  const isCampaignsDimension = dimension.id === 'campaigns'
  const isRealmsDimension = dimension.id === 'metadata:realms'
  const isRegionsDimension = dimension.id === 'metadata:regions'
  const usesCollectionLayout =
    isAreasDimension ||
    isItemsDimension ||
    isEquipmentDimension ||
    isCharactersDimension ||
    isOutfitsDimension ||
    isEnemiesDimension ||
    isQuestsDimension ||
    isGrimoireDimension ||
    isCampaignsDimension ||
    isRealmsDimension ||
    isRegionsDimension
  const hasVisualEditor =
    isWorldDimension ||
    isAreasDimension ||
    isItemsDimension ||
    isEquipmentDimension ||
    isCharactersDimension ||
    isOutfitsDimension ||
    isStarterKitDimension ||
    isEnemiesDimension ||
    isQuestsDimension ||
    isGrimoireDimension ||
    isCampaignsDimension ||
    isRealmsDimension ||
    isRegionsDimension
  const [editorMode, setEditorMode] = useState<'visual' | 'json'>('visual')
  const parsedAreas = isAreasDimension
    ? parseAreaCollection(zhText, enText)
    : null
  const parsedWorld = isWorldDimension ? parseWorldPair(zhText, enText) : null
  const parsedItems = isItemsDimension
    ? parseItemCollection(zhText, enText)
    : null
  const parsedEquipment = isEquipmentDimension
    ? parseEquipmentCollection(zhText, enText)
    : null
  const parsedCharacters = isCharactersDimension
    ? parseCharacterCollection(zhText, enText)
    : null
  const parsedOutfits = isOutfitsDimension
    ? parseOutfitCollection(zhText, enText)
    : null
  const parsedStarterKit = isStarterKitDimension
    ? parseStarterKitPair(zhText, enText)
    : null
  const parsedEnemies = isEnemiesDimension
    ? parseEnemyCollection(zhText, enText)
    : null
  const parsedQuests = isQuestsDimension
    ? parseQuestCollection(zhText, enText)
    : null
  const parsedGrimoire = isGrimoireDimension
    ? parseAbilityCollection(zhText, enText)
    : null
  const parsedCampaigns = isCampaignsDimension
    ? parseCampaignCollection(zhText, enText)
    : null
  const parsedRealms = isRealmsDimension
    ? parseRealmCollection(zhText, enText)
    : null
  const parsedRegions = isRegionsDimension
    ? parseRegionCollection(zhText, enText)
    : null
  const availableCatalogIds = useMemo(
    () => catalogIds(response.source),
    [response.source]
  )
  const availableAreaIds = useMemo(
    () => metadataIds(response.source, 'areas'),
    [response.source]
  )
  const availableCharacterIds = useMemo(
    () => metadataIds(response.source, 'characters'),
    [response.source]
  )
  const availableEnemyIds = useMemo(
    () => metadataIds(response.source, 'enemies'),
    [response.source]
  )
  const availableItemIds = useMemo(
    () => metadataIds(response.source, 'items'),
    [response.source]
  )
  const availableEquipmentIds = useMemo(
    () => metadataIds(response.source, 'equipment'),
    [response.source]
  )
  const availableAbilityIds = useMemo(
    () => metadataIds(response.source, 'grimoire'),
    [response.source]
  )
  const availableRealmIds = useMemo(
    () => metadataIds(response.source, 'realms'),
    [response.source]
  )
  const availableRegionIds = useMemo(
    () => metadataIds(response.source, 'regions'),
    [response.source]
  )
  const questValidationIssues =
    isQuestsDimension && parsedQuests?.collection
      ? validateQuestCollection(parsedQuests.collection, {
          areaIds: availableAreaIds,
          characterIds: availableCharacterIds,
          enemyIds: availableEnemyIds,
          itemIds: availableItemIds,
          equipmentIds: availableEquipmentIds,
          abilityIds: availableAbilityIds,
        })
      : []
  const questBlockingMessage = isQuestsDimension
    ? (parsedQuests?.error ??
      questValidationIssues.find((issue) => issue.severity === 'error')
        ?.message ??
      null)
    : null
  let draftBilingualMessage: string | undefined
  let draftSource = response.source
  try {
    draftSource = structuredClone(response.source)
    dimension.write(draftSource, 'zh', JSON.parse(zhText) as JsonValue)
    dimension.write(draftSource, 'en', JSON.parse(enText) as JsonValue)
    draftBilingualMessage = languageIssues(draftSource, true).find((issue) =>
      issue.startsWith(dimension.id.replace(':', '.'))
    )
  } catch {
    // JSON parse errors are reported by the JSON editor and save handler.
  }
  const editorBlockingMessage =
    questBlockingMessage ??
    (draftBilingualMessage && issueText(draftBilingualMessage))
  // A toast has no room for more.
  const submitBlockingMessage = checkWorld(response.source, {
    publication: true,
  })
    .slice(0, 5)
    .map(issueText)
    .join('\n')
  const referencesTo = (ids: string[]) => {
    const remaining = structuredClone(draftSource)
    for (const locale of ['zh', 'en'] as const) {
      const entries = dimension.read(remaining, locale)
      if (Array.isArray(entries))
        dimension.write(
          remaining,
          locale,
          entries.filter(
            (entry) => !isJsonObject(entry) || !ids.includes(String(entry.id))
          )
        )
    }
    return lostReferences(draftSource, remaining)
  }
  const saveMutation = useSaveWorldSourceMutation(response.source.worldId)
  const submitMutation = useSubmitWorldMutation(response.source.worldId)
  const restoreMutation = useRestoreMutation(response.source.worldId)
  const [showHistory, setShowHistory] = useState(false)
  const [oldRevision, setOldRevision] = useState('')
  const historyQuery = useRevisionsQuery(
    response.source.worldId,
    response.baseRevision,
    showHistory
  )
  const history = historyQuery.data?.revisions.filter(
    ({ revision }) => revision !== response.baseRevision
  )
  const repository = useStudioSession().data?.repository
  const isOwner = activeWorld?.role === 'owner'
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()

  const save = async () => {
    if (editorBlockingMessage) {
      toast.error(`Validation failed: ${editorBlockingMessage}`)
      return
    }
    try {
      const zhValue = JSON.parse(zhText) as JsonValue
      const enValue = JSON.parse(enText) as JsonValue
      const nextSource = { ...structuredClone(response.source), author }
      dimension.write(nextSource, 'zh', zhValue)
      dimension.write(nextSource, 'en', enValue)
      const { revision } = await saveMutation.mutateAsync({
        baseRevision: response.baseRevision,
        source: nextSource,
      })
      onSaved(revision)
    } catch (error) {
      if (error instanceof SyntaxError) {
        toast.error(`Invalid JSON: ${error.message}`)
      }
      // The newer revision brings up the notice that the world was updated.
      if (isRevisionConflict(error)) await refetch()
    }
  }

  const submit = () => {
    const world = response.source.locales.zh.metadata.world
    const available = isJsonObject(world) && world.available === true
    requestConfirmation({
      title: `Submit ${activeWorld?.name ?? 'this world'} to the repository?`,
      desc: submissionNotice(available, response.baseRevision),
      confirmText: 'Agree and submit',
      onConfirm: () => submitMutation.mutate(response.baseRevision),
    })
  }

  const explainCommand = () => {
    const { worldId } = response.source
    requestConfirmation({
      title: 'Publish with a command',
      desc: (
        <div className='space-y-2'>
          <p>
            This Studio has no repository, so a command publishes the world.
            Save the file as <code>worlds/{worldId}/world.json</code> in a copy
            of the code, then run this in <code>apps/engine</code>:
          </p>
          <pre className='rounded-md bg-muted p-2 text-xs break-all whitespace-pre-wrap'>
            {`WORLD_DATA_ID=<ID> node --run publish-module -- ../../worlds/${worldId} --write`}
          </pre>
        </div>
      ),
      confirmText: 'Download world.json',
      onConfirm: () => {
        const link = document.createElement('a')
        link.href = URL.createObjectURL(
          new Blob([JSON.stringify(response.source, null, 2)])
        )
        link.download = 'world.json'
        link.click()
        URL.revokeObjectURL(link.href)
      },
    })
  }

  /** Without a revision it is the published version. */
  const restore = (revision?: number) =>
    requestConfirmation({
      title: revision
        ? `恢复第 ${revision} 版？Restore revision ${revision}?`
        : '恢复已发布的版本？Restore the published version?',
      desc: `${revision ? '这一版' : '玩家现在看到的内容'}会成为整个世界最新的草稿，现在的草稿留在历史版本里。${revision ? 'This revision' : 'What players get now'} becomes the newest draft, in all sections of this world. The current draft stays in the revision history.`,
      confirmText: '恢复 Restore',
      destructive: true,
      onConfirm: () =>
        restoreMutation.mutate(
          { baseRevision: response.baseRevision, revision },
          {
            onError: (error) => {
              if (isRevisionConflict(error)) void refetch()
            },
          }
        ),
    })

  const updateItems = (collection: ItemCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateWorld = (pair: WorldPair) => {
    setZhText(formatJson(pair.zh))
    setEnText(formatJson(pair.en))
    setDirty(true)
  }

  const updateAreas = (collection: AreaCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateEquipment = (collection: EquipmentCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateCharacters = (collection: CharacterCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateOutfits = (collection: OutfitCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateStarterKit = (kit: StarterKitRecord) => {
    setZhText(formatJson(kit))
    setEnText(formatJson(kit))
    setDirty(true)
  }

  const updateEnemies = (collection: EnemyCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateQuests = (collection: QuestCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateGrimoire = (collection: AbilityCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateCampaigns = (collection: CampaignCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateRealms = (collection: RealmCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const updateRegions = (collection: RegionCollection) => {
    setZhText(formatJson(collection.zh))
    setEnText(formatJson(collection.en))
    setDirty(true)
  }

  const saveDisabled =
    !dirty ||
    outdated ||
    saveMutation.isPending ||
    Boolean(editorBlockingMessage)
  const submitDisabled =
    dirty ||
    submitMutation.isPending ||
    restoreMutation.isPending ||
    Boolean(editorBlockingMessage) ||
    Boolean(submitBlockingMessage)

  const failure =
    saveMutation.error || submitMutation.error || restoreMutation.error

  const saveHint = !dirty
    ? 'No unsaved changes.'
    : outdated
      ? 'Cannot save: load the latest version first.'
      : editorBlockingMessage && `Cannot save yet: ${editorBlockingMessage}`

  const workspaceActions = (
    <div className='space-y-1'>
      <div className='flex flex-wrap gap-2'>
        {hasVisualEditor && (
          <div className='flex rounded-md border p-0.5'>
            {(['visual', 'json'] as const).map((mode) => (
              <Button
                key={mode}
                type='button'
                size='sm'
                variant={editorMode === mode ? 'secondary' : 'ghost'}
                className='h-7 capitalize'
                onClick={() => setEditorMode(mode)}
              >
                {mode}
              </Button>
            ))}
          </div>
        )}
        <Button variant='outline' disabled={saveDisabled} onClick={save}>
          <Save className='me-2 size-4' />
          {saveMutation.isPending ? 'Saving…' : 'Save draft'}
        </Button>
        <Button
          variant='outline'
          disabled={dirty || restoreMutation.isPending}
          onClick={() => restore()}
        >
          <History className='me-2 size-4' />
          Restore published
        </Button>
        {isOwner && repository !== undefined && (
          <Button
            disabled={submitDisabled}
            title={editorBlockingMessage ?? submitBlockingMessage ?? undefined}
            onClick={repository ? submit : explainCommand}
          >
            <CloudUpload className='me-2 size-4' />
            {!repository
              ? 'Publish with a command'
              : submitMutation.isPending
                ? 'Submitting…'
                : 'Submit to repository'}
          </Button>
        )}
      </div>
      {/* Always two lines high and as wide as the buttons, so that the form stays in place while the writer types. */}
      <p className='min-h-8 w-0 min-w-full text-xs text-muted-foreground'>
        {saveHint}
      </p>
    </div>
  )

  return (
    <>
      {(!usesCollectionLayout || editorMode === 'json') && (
        <div className='flex flex-wrap items-end justify-between gap-4 border-b pb-3'>
          <div>
            <h1 className='text-sm font-bold'>{activeWorld?.name}</h1>
            <p className='text-xs text-muted-foreground'>
              Draft revision {response.baseRevision}
            </p>
          </div>
          {workspaceActions}
        </div>
      )}

      {confirmationDialog}
      {activeWorld && !isOwner && (
        <p className='text-xs text-muted-foreground'>
          Only the owner of this world can submit it.
        </p>
      )}
      {submitBlockingMessage && (
        <p className='text-xs text-muted-foreground'>
          Not ready to submit: {submitBlockingMessage.split('\n')[0]}
        </p>
      )}
      {submitMutation.data && (
        <p
          role='status'
          className='rounded-md border bg-muted p-3 text-sm break-words'
        >
          {submitMutation.data.pullRequest ? (
            <>
              Revision {submitMutation.variables} is submitted. Players get it
              after this pull request is merged:{' '}
              <a
                className='underline'
                href={submitMutation.data.pullRequest}
                target='_blank'
                rel='noreferrer'
              >
                {submitMutation.data.pullRequest}
              </a>
            </>
          ) : (
            'Nothing was submitted, because the repository has exactly this world already.'
          )}
        </p>
      )}

      {outdated && !saveMutation.isPending && (
        <div
          role='alert'
          className='flex flex-wrap items-center justify-between gap-3 rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm text-destructive'
        >
          <p>
            This world has been updated. Your edits here cannot be saved on top
            of it; loading the latest version discards them.
          </p>
          <Button variant='outline' size='sm' onClick={() => setDirty(false)}>
            Load latest version
          </Button>
        </div>
      )}

      {!outdated && failure && (
        <div
          role='alert'
          className='rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm whitespace-pre-wrap text-destructive'
        >
          {issueText(failure.message)}
        </div>
      )}

      <fieldset
        disabled={saveMutation.isPending || restoreMutation.isPending}
        className='grid min-h-0 min-w-0 flex-1 gap-4'
      >
        <EntryReferences value={referencesTo}>
          {hasVisualEditor && editorMode === 'visual' ? (
            isWorldDimension && parsedWorld?.pair ? (
              <WorldVisualEditor
                pair={parsedWorld.pair}
                author={author}
                onAuthorChange={(name) => {
                  setAuthor(name)
                  setDirty(true)
                }}
                areaIds={availableAreaIds}
                characterIds={availableCharacterIds}
                onChange={updateWorld}
              />
            ) : isAreasDimension && parsedAreas?.collection ? (
              <AreaVisualEditor
                collection={parsedAreas.collection}
                realmIds={availableRealmIds}
                regionIds={availableRegionIds}
                actions={workspaceActions}
                onChange={updateAreas}
              />
            ) : isItemsDimension && parsedItems?.collection ? (
              <ItemsVisualEditor
                collection={parsedItems.collection}
                actions={workspaceActions}
                onChange={updateItems}
              />
            ) : isEquipmentDimension && parsedEquipment?.collection ? (
              <EquipmentVisualEditor
                collection={parsedEquipment.collection}
                actions={workspaceActions}
                onChange={updateEquipment}
              />
            ) : isCharactersDimension && parsedCharacters?.collection ? (
              <CharacterVisualEditor
                collection={parsedCharacters.collection}
                actions={workspaceActions}
                onChange={updateCharacters}
              />
            ) : isOutfitsDimension && parsedOutfits?.collection ? (
              <OutfitVisualEditor
                collection={parsedOutfits.collection}
                actions={workspaceActions}
                onChange={updateOutfits}
              />
            ) : isStarterKitDimension && parsedStarterKit?.kit ? (
              <StarterKitVisualEditor
                kit={parsedStarterKit.kit}
                catalogIds={availableCatalogIds}
                onChange={updateStarterKit}
              />
            ) : isEnemiesDimension && parsedEnemies?.collection ? (
              <EnemyVisualEditor
                collection={parsedEnemies.collection}
                catalogIds={availableCatalogIds}
                abilityIds={availableAbilityIds}
                actions={workspaceActions}
                onChange={updateEnemies}
              />
            ) : isQuestsDimension && parsedQuests?.collection ? (
              <QuestVisualEditor
                collection={parsedQuests.collection}
                actions={workspaceActions}
                validationIssues={questValidationIssues}
                areaIds={availableAreaIds}
                characterIds={availableCharacterIds}
                enemyIds={availableEnemyIds}
                itemIds={availableItemIds}
                equipmentIds={availableEquipmentIds}
                abilityIds={availableAbilityIds}
                onChange={updateQuests}
              />
            ) : isGrimoireDimension && parsedGrimoire?.collection ? (
              <GrimoireVisualEditor
                collection={parsedGrimoire.collection}
                actions={workspaceActions}
                onChange={updateGrimoire}
              />
            ) : isCampaignsDimension && parsedCampaigns?.collection ? (
              <CampaignVisualEditor
                collection={parsedCampaigns.collection}
                areaIds={availableAreaIds}
                actions={workspaceActions}
                onChange={updateCampaigns}
              />
            ) : isRealmsDimension && parsedRealms?.collection ? (
              <RealmVisualEditor
                collection={parsedRealms.collection}
                areaIds={availableAreaIds}
                actions={workspaceActions}
                onChange={updateRealms}
              />
            ) : isRegionsDimension && parsedRegions?.collection ? (
              <RegionVisualEditor
                collection={parsedRegions.collection}
                realmIds={availableRealmIds}
                areaIds={availableAreaIds}
                actions={workspaceActions}
                onChange={updateRegions}
              />
            ) : (
              <Card className='border-destructive/50'>
                <CardHeader>
                  <CardTitle className='text-base text-destructive'>
                    {dimension.label} cannot be shown visually
                  </CardTitle>
                </CardHeader>
                <CardContent className='space-y-3 text-sm'>
                  <p>
                    {parsedItems?.error ??
                      parsedWorld?.error ??
                      parsedAreas?.error ??
                      parsedEquipment?.error ??
                      parsedCharacters?.error ??
                      parsedOutfits?.error ??
                      parsedStarterKit?.error ??
                      parsedEnemies?.error ??
                      parsedQuests?.error ??
                      parsedGrimoire?.error ??
                      parsedCampaigns?.error ??
                      parsedRealms?.error ??
                      parsedRegions?.error}
                  </p>
                  <Button
                    variant='outline'
                    onClick={() => setEditorMode('json')}
                  >
                    Open JSON editor
                  </Button>
                </CardContent>
              </Card>
            )
          ) : (
            <div className='min-w-0 space-y-3'>
              {editorBlockingMessage && (
                <div
                  role='alert'
                  className='rounded-md border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-950 dark:border-red-900 dark:bg-red-950/30 dark:text-red-100'
                >
                  <p className='font-medium'>Validation failed</p>
                  <p className='mt-1 text-xs'>{editorBlockingMessage}</p>
                </div>
              )}
              <div className='grid min-w-0 gap-4 lg:grid-cols-2'>
                {(
                  [
                    ['zh', zhText, setZhText, '中文'],
                    ['en', enText, setEnText, 'English'],
                  ] as const
                ).map(([locale, value, setter, label]) => (
                  <Card key={locale} className='min-w-0'>
                    <CardHeader className='py-4'>
                      <CardTitle className='text-base'>{label}</CardTitle>
                    </CardHeader>
                    <CardContent>
                      <Textarea
                        aria-label={`${dimension.label} ${label}`}
                        value={value}
                        spellCheck={false}
                        className='min-h-[58vh] resize-y font-mono text-xs leading-5'
                        onChange={(event) => {
                          setter(event.target.value)
                          setDirty(true)
                        }}
                      />
                    </CardContent>
                  </Card>
                ))}
              </div>
            </div>
          )}
        </EntryReferences>
      </fieldset>
      <div className='flex flex-wrap items-center gap-3 border-t pt-4'>
        <Button
          variant='outline'
          aria-expanded={showHistory}
          onClick={() => setShowHistory(!showHistory)}
        >
          历史版本 Revision history
        </Button>
        {showHistory && <QueryError query={historyQuery} />}
        {showHistory && history?.length === 0 && (
          <p className='text-sm text-muted-foreground'>
            还没有更早的版本。There are no older revisions yet.
          </p>
        )}
        {showHistory && history && history.length > 0 && (
          <>
            <select
              aria-label='要恢复的版本 Revision to restore'
              className='h-9 max-w-full rounded-md border bg-transparent px-2 text-sm'
              value={oldRevision}
              onChange={(event) => setOldRevision(event.target.value)}
            >
              <option value=''>选择版本 Select revision</option>
              {history.map(({ revision, createdAt }) => (
                <option key={revision} value={revision}>
                  第 {revision} 版 Revision {revision} · {createdAt} UTC
                </option>
              ))}
            </select>
            <Button
              variant='outline'
              disabled={dirty || restoreMutation.isPending || !oldRevision}
              onClick={() => restore(Number(oldRevision))}
            >
              恢复这一版 Restore revision
            </Button>
            {dirty && (
              <p className='text-xs text-muted-foreground'>
                请先保存现在的修改。Save your edits first.
              </p>
            )}
          </>
        )}
      </div>
    </>
  )
}
