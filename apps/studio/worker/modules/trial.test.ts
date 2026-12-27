import { readFileSync } from 'node:fs'
import type { WorldMetadata } from '@anify/module-contract'
import { checkWorld, type WorldSource } from '@anify/module-contract/check'
import { expect, it } from 'vitest'
import { sampleWorld } from '../../../../packages/module-contract/tests/sample.ts'
import { resolveWorldDefaultAreaId } from '../../../engine/src/app/world/resolveWorldDefaultArea.ts'
import { GALLERY } from '../../shared/gallery.ts'
import { trialWorld } from './trial.ts'

it('starts a trial where the published world starts, although it has another ID', () => {
  const world = sampleWorld() as WorldSource
  for (const { metadata } of Object.values(world.locales) as unknown as { metadata: WorldMetadata }[]) {
    metadata.world.available = false
    const [home] = metadata.realms
    // First in the list, so a trial that forgot to rename the realm of the world would begin here.
    metadata.realms.unshift({ ...home, id: 'far-away', defaultAreaId: 'marsh', connectedRealms: [home.id] })
    home.connectedRealms = ['far-away']
  }
  expect(checkWorld(world, { publication: true })).toEqual([])
  const trial = trialWorld(world, 'draft-Abc_-1')
  expect(checkWorld(trial, { publication: true })).toEqual([])
  const start = ({ locales }: WorldSource) => resolveWorldDefaultAreaId(locales.zh.metadata as unknown as WorldMetadata)
  expect([start(world), start(trial)]).toEqual(['harbor', 'harbor'])
  const { world: about, areas, realms } = trial.locales.en.metadata as unknown as WorldMetadata
  expect([about.id, about.available, realms[0].connectedRealms, new Set(areas.map(({ realmId }) => realmId))]).toEqual(['draft-Abc_-1', true, ['draft-Abc_-1'], new Set(['draft-Abc_-1'])])
  expect(world.worldId).toBe('test-bay')
})

it('offers only pictures that the website has', () => {
  for (const { path } of GALLERY) expect(readFileSync(new URL(`../../../web/public${path}`, import.meta.url)).length).toBeGreaterThan(0)
})
