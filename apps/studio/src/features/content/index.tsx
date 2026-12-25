import { useMemo, useState } from 'react'
import { useLocation } from '@tanstack/react-router'
import { CloudUpload, Cuboid, Save } from 'lucide-react'
import { toast } from 'sonner'
import { useWorld } from '@/context/world-context'
import { useConfirmDialog } from '@/hooks/use-confirm-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { ConfigDrawer } from '@/components/config-drawer'
import { Header } from '@/components/layout/header'
import { Main } from '@/components/layout/main'
import { ProfileDropdown } from '@/components/profile-dropdown'
import { Search } from '@/components/search'
import { ThemeSwitch } from '@/components/theme-switch'
import type { World } from '@/features/worlds/data/schema'
import {
  validateAllBilingualDimensions,
  validateBilingualDimension,
} from '../../../shared/bilingual-validation'
import { validatePublishedWorldSource } from '../../../worker/content-contract'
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
import {
  parseEnemyCollection,
  type EnemyCollection,
} from './enemy-editor-model'
import { EnemyVisualEditor } from './enemy-visual-editor'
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
  usePublishWorldMutation,
  useSaveWorldSourceMutation,
  useWorldSourceQuery,
} from './hooks'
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
  parseSceneCatalogCollection,
  parseSceneCollection,
  type SceneCatalogCollection,
  type SceneCollection,
} from './scene-content-editor-model'
import {
  SceneCatalogVisualEditor,
  SceneVisualEditor,
} from './scene-content-visual-editors'
import { SceneEditorDialog } from './scene-editor-dialog'
import { applySceneGeometry } from './scene-geometry'
import {
  parseStarterKitPair,
  type StarterKitRecord,
} from './starter-kit-editor-model'
import { StarterKitVisualEditor } from './starter-kit-visual-editor'
import type {
  JsonObject,
  JsonValue,
  StudioLocale,
  WorldSourceResponse,
  WorldSourceSnapshot,
} from './types'
import {
  parseWorldPair,
  publicationNotice,
  type WorldPair,
} from './world-editor-model'
import { WorldVisualEditor } from './world-visual-editor'

const METADATA_ORDER = [
  'world',
  'areas',
  'characters',
  'outfits',
  'starterKit',
  'equipment',
  'items',
  'quests',
  'scenes',
  'enemies',
  'grimoire',
  'realms',
  'regions',
] as const

type Dimension = {
  id: string
  label: string
  read: (source: WorldSourceSnapshot, locale: StudioLocale) => JsonValue
  write: (
    source: WorldSourceSnapshot,
    locale: StudioLocale,
    value: JsonValue
  ) => void
}

function dimensionsFor(): Dimension[] {
  const dimensions: Dimension[] = METADATA_ORDER.map((key) => ({
    id: `metadata:${key}`,
    label: key,
    read: (snapshot, locale) => snapshot.locales[locale].metadata[key] ?? null,
    write: (snapshot, locale, value) => {
      snapshot.locales[locale].metadata[key] = value
    },
  }))

  for (const key of ['campaigns', 'sceneCatalog'] as const) {
    dimensions.push({
      id: key,
      label: key,
      read: (snapshot, locale) => snapshot.locales[locale][key],
      write: (snapshot, locale, value) => {
        snapshot.locales[locale][key] = value as JsonValue[]
      },
    })
  }
  return dimensions
}

function formatJson(value: JsonValue): string {
  return JSON.stringify(value, null, 2)
}

function isJsonObject(value: JsonValue | undefined): value is JsonObject {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function sceneTargets(source: WorldSourceSnapshot) {
  const areas = source.locales.zh.metadata.areas
  const result = { town: [] as string[], adventure: [] as string[] }
  if (!Array.isArray(areas)) return result
  for (const area of areas) {
    if (!isJsonObject(area) || typeof area.id !== 'string') continue
    if (area.type === 'town') result.town.push(area.id)
    if (area.type === 'adventure') result.adventure.push(area.id)
  }
  return result
}

function catalogIds(source: WorldSourceSnapshot): string[] {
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

function metadataIds(source: WorldSourceSnapshot, dimension: string): string[] {
  const value = source.locales.zh.metadata[dimension]
  if (!Array.isArray(value)) return []
  return value
    .flatMap((entry) =>
      isJsonObject(entry) && typeof entry.id === 'string' ? [entry.id] : []
    )
    .sort()
}

export function WorldContent() {
  const { activeWorld, activeWorldId } = useWorld()
  const href = useLocation({ select: (location) => location.href })
  const requestedDimensionId = useMemo(() => {
    const query = href.split('?')[1] ?? ''
    return new URLSearchParams(query).get('dimension') ?? ''
  }, [href])
  const sourceQuery = useWorldSourceQuery(activeWorldId)
  const sourceResponse = sourceQuery.data
  const dimensions = useMemo(() => dimensionsFor(), [])
  const dimension = dimensions.find(
    (candidate) => candidate.id === requestedDimensionId
  )

  if (!activeWorldId) {
    return (
      <Main>
        <h1 className='text-2xl font-bold'>World Content</h1>
        <p className='text-muted-foreground'>Create or select a world first.</p>
      </Main>
    )
  }

  return (
    <>
      <Header fixed>
        <Search />
        <div className='ms-auto flex items-center gap-3'>
          <ThemeSwitch />
          <ConfigDrawer />
          <ProfileDropdown />
        </div>
      </Header>
      <Main className='flex flex-1 flex-col gap-5 pt-2'>
        {sourceQuery.isLoading && (
          <p className='text-muted-foreground'>Loading world source…</p>
        )}
        {sourceQuery.error && (
          <p className='text-destructive'>{sourceQuery.error.message}</p>
        )}
        {sourceResponse && dimension && (
          <DimensionWorkspace
            key={`${sourceResponse.baseRevision}:${sourceResponse.publishedRevision}:${dimension.id}`}
            activeWorld={activeWorld}
            dimension={dimension}
            response={sourceResponse}
            refetch={sourceQuery.refetch}
          />
        )}
      </Main>
    </>
  )
}

function DimensionWorkspace({
  activeWorld,
  dimension,
  response,
  refetch,
}: {
  activeWorld: World | undefined
  dimension: Dimension
  response: WorldSourceResponse
  refetch: () => Promise<unknown>
}) {
  const [zhText, setZhText] = useState(() =>
    formatJson(dimension.read(response.source, 'zh'))
  )
  const [enText, setEnText] = useState(() =>
    formatJson(dimension.read(response.source, 'en'))
  )
  const [dirty, setDirty] = useState(false)
  const isAreasDimension = dimension.id === 'metadata:areas'
  const isWorldDimension = dimension.id === 'metadata:world'
  const isItemsDimension = dimension.id === 'metadata:items'
  const isEquipmentDimension = dimension.id === 'metadata:equipment'
  const isCharactersDimension = dimension.id === 'metadata:characters'
  const isOutfitsDimension = dimension.id === 'metadata:outfits'
  const isStarterKitDimension = dimension.id === 'metadata:starterKit'
  const isEnemiesDimension = dimension.id === 'metadata:enemies'
  const isQuestsDimension = dimension.id === 'metadata:quests'
  const isScenesDimension = dimension.id === 'metadata:scenes'
  const isGrimoireDimension = dimension.id === 'metadata:grimoire'
  const isCampaignsDimension = dimension.id === 'campaigns'
  const isSceneCatalogDimension = dimension.id === 'sceneCatalog'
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
    isScenesDimension ||
    isGrimoireDimension ||
    isCampaignsDimension ||
    isSceneCatalogDimension ||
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
    isScenesDimension ||
    isGrimoireDimension ||
    isCampaignsDimension ||
    isSceneCatalogDimension ||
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
  const parsedScenes = isScenesDimension
    ? parseSceneCollection(zhText, enText)
    : null
  const parsedGrimoire = isGrimoireDimension
    ? parseAbilityCollection(zhText, enText)
    : null
  const parsedCampaigns = isCampaignsDimension
    ? parseCampaignCollection(zhText, enText)
    : null
  const parsedSceneCatalog = isSceneCatalogDimension
    ? parseSceneCatalogCollection(zhText, enText)
    : null
  const parsedRealms = isRealmsDimension
    ? parseRealmCollection(zhText, enText)
    : null
  const parsedRegions = isRegionsDimension
    ? parseRegionCollection(zhText, enText)
    : null
  const scenesValue = response.source.locales.zh.metadata.scenes
  const scenes = isJsonObject(scenesValue) ? scenesValue : null
  const sceneIds = scenes ? Object.keys(scenes).sort() : []
  const [sceneId, setSceneId] = useState(sceneIds[0] ?? '')
  const [sceneEditorOpen, setSceneEditorOpen] = useState(false)
  const availableSceneTargets = useMemo(
    () => sceneTargets(response.source),
    [response.source]
  )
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
  let draftBilingualMessage: string | null = null
  try {
    const draftSource = structuredClone(response.source)
    dimension.write(draftSource, 'zh', JSON.parse(zhText) as JsonValue)
    dimension.write(draftSource, 'en', JSON.parse(enText) as JsonValue)
    draftBilingualMessage =
      validateBilingualDimension(draftSource, dimension.id)[0]?.message ?? null
  } catch {
    // JSON parse errors are reported by the JSON editor and save handler.
  }
  const editorBlockingMessage =
    questBlockingMessage ?? draftBilingualMessage ?? null
  let publishBlockingMessage =
    validateAllBilingualDimensions(response.source)[0]?.message ?? null
  if (!publishBlockingMessage) {
    try {
      validatePublishedWorldSource(response.source)
    } catch (error) {
      publishBlockingMessage =
        error instanceof Error ? error.message : 'Publication validation failed'
    }
  }
  const saveMutation = useSaveWorldSourceMutation(response.source.worldId)
  const publishMutation = usePublishWorldMutation(response.source.worldId)
  const { requestConfirmation, confirmationDialog } = useConfirmDialog()

  const save = async () => {
    if (editorBlockingMessage) {
      toast.error(`Validation failed: ${editorBlockingMessage}`)
      return
    }
    try {
      const zhValue = JSON.parse(zhText) as JsonValue
      const enValue = JSON.parse(enText) as JsonValue
      const nextSource = structuredClone(response.source)
      dimension.write(nextSource, 'zh', zhValue)
      dimension.write(nextSource, 'en', enValue)
      await saveMutation.mutateAsync({
        baseRevision: response.baseRevision,
        source: nextSource,
      })
      setDirty(false)
      await refetch()
    } catch (error) {
      if (error instanceof SyntaxError) {
        toast.error(`Invalid JSON: ${error.message}`)
      }
    }
  }

  const publish = () => {
    if (editorBlockingMessage) {
      toast.error(`Validation failed: ${editorBlockingMessage}`)
      return
    }
    if (publishBlockingMessage) {
      toast.error(`Validation failed: ${publishBlockingMessage}`)
      return
    }
    const world = response.source.locales.zh.metadata.world
    const available = isJsonObject(world) && world.available === true
    requestConfirmation({
      title: `Publish ${activeWorld?.name ?? 'this world'}?`,
      desc: publicationNotice(available, response.baseRevision),
      confirmText: 'Publish',
      onConfirm: () =>
        publishMutation.mutate(response.baseRevision, {
          onSuccess: () => void refetch(),
        }),
    })
  }

  const saveScene = async (scene: Record<string, unknown>) => {
    if (!sceneId) throw new Error('No scene selected')
    const nextSource = applySceneGeometry(response.source, sceneId, scene)
    await saveMutation.mutateAsync({
      baseRevision: response.baseRevision,
      source: nextSource,
    })
    window.setTimeout(() => void refetch(), 0)
  }

  const selectedScene = scenes?.[sceneId]
  const canEditScene =
    (isScenesDimension || isSceneCatalogDimension) &&
    isJsonObject(selectedScene)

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

  const updateScenes = (collection: SceneCollection) => {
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

  const updateSceneCatalog = (collection: SceneCatalogCollection) => {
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
    !dirty || saveMutation.isPending || Boolean(editorBlockingMessage)
  const publishDisabled =
    dirty ||
    publishMutation.isPending ||
    response.publishedRevision === response.baseRevision ||
    Boolean(editorBlockingMessage) ||
    Boolean(publishBlockingMessage)

  const workspaceActions = (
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
      <Button
        variant='outline'
        disabled={saveDisabled}
        title={editorBlockingMessage ?? undefined}
        onClick={save}
      >
        <Save className='me-2 size-4' />
        {saveMutation.isPending ? 'Saving…' : 'Save draft'}
      </Button>
      <Button
        disabled={publishDisabled}
        title={editorBlockingMessage ?? publishBlockingMessage ?? undefined}
        onClick={publish}
      >
        <CloudUpload className='me-2 size-4' />
        {publishMutation.isPending ? 'Publishing…' : 'Publish to Engine'}
      </Button>
    </div>
  )

  return (
    <>
      {(!usesCollectionLayout || editorMode === 'json') && (
        <div className='flex flex-wrap items-end justify-between gap-4 border-b pb-3'>
          <div>
            <div className='flex items-center gap-2'>
              <h1 className='text-sm font-bold'>{activeWorld?.name}</h1>
              {response.publishedRevision && <Badge>Published</Badge>}
            </div>
            <p className='text-xs text-muted-foreground'>
              Draft revision {response.baseRevision} · Published{' '}
              {response.publishedRevision ?? 'never'}
            </p>
          </div>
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
            {dimension.id === 'metadata:scenes' && editorMode === 'json' && (
              <>
                <select
                  aria-label='Scene to edit'
                  value={sceneId}
                  className='h-9 max-w-52 rounded-md border bg-background px-3 text-sm'
                  onChange={(event) => setSceneId(event.target.value)}
                >
                  {sceneIds.map((id) => (
                    <option key={id} value={id}>
                      {id}
                    </option>
                  ))}
                </select>
                <Button
                  variant='outline'
                  disabled={!canEditScene || dirty}
                  onClick={() => setSceneEditorOpen(true)}
                >
                  <Cuboid className='me-2 size-4' /> Gaussian editor
                </Button>
              </>
            )}
            <Button
              variant='outline'
              disabled={saveDisabled}
              title={editorBlockingMessage ?? undefined}
              onClick={save}
            >
              <Save className='me-2 size-4' />
              {saveMutation.isPending ? 'Saving…' : 'Save draft'}
            </Button>
            <Button
              disabled={publishDisabled}
              title={
                editorBlockingMessage ?? publishBlockingMessage ?? undefined
              }
              onClick={publish}
            >
              <CloudUpload className='me-2 size-4' />
              {publishMutation.isPending ? 'Publishing…' : 'Publish to Engine'}
            </Button>
          </div>
        </div>
      )}

      {confirmationDialog}
      {publishBlockingMessage && (
        <p className='text-xs text-muted-foreground'>
          Not ready to publish: {publishBlockingMessage.split('\n')[0]}
        </p>
      )}

      {(saveMutation.error || publishMutation.error) && (
        <div
          role='alert'
          className='rounded-md border border-destructive/40 bg-destructive/10 p-3 text-sm whitespace-pre-wrap text-destructive'
        >
          {(saveMutation.error || publishMutation.error)?.message}
        </div>
      )}

      <div className='grid min-h-0 flex-1 gap-4'>
        {hasVisualEditor && editorMode === 'visual' ? (
          isWorldDimension && parsedWorld?.pair ? (
            <WorldVisualEditor
              pair={parsedWorld.pair}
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
          ) : isScenesDimension && parsedScenes?.collection ? (
            <SceneVisualEditor
              collection={parsedScenes.collection}
              selectedId={sceneId}
              gaussianDisabled={dirty}
              onSelectedIdChange={setSceneId}
              onOpenGaussian={() => setSceneEditorOpen(true)}
              actions={workspaceActions}
              onChange={updateScenes}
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
          ) : isSceneCatalogDimension && parsedSceneCatalog?.collection ? (
            <SceneCatalogVisualEditor
              collection={parsedSceneCatalog.collection}
              sceneIds={sceneIds}
              gaussianDisabled={dirty}
              onOpenGaussian={(id) => {
                setSceneId(id)
                setSceneEditorOpen(true)
              }}
              actions={workspaceActions}
              onChange={updateSceneCatalog}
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
                    parsedScenes?.error ??
                    parsedGrimoire?.error ??
                    parsedCampaigns?.error ??
                    parsedSceneCatalog?.error ??
                    parsedRealms?.error ??
                    parsedRegions?.error}
                </p>
                <Button variant='outline' onClick={() => setEditorMode('json')}>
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
      </div>
      {canEditScene && (
        <SceneEditorDialog
          open={sceneEditorOpen}
          worldId={response.source.worldId}
          sceneId={sceneId}
          scene={selectedScene as unknown as Record<string, unknown>}
          sceneTargets={availableSceneTargets}
          onOpenChange={setSceneEditorOpen}
          onSave={saveScene}
        />
      )}
    </>
  )
}
