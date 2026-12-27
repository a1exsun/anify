import type { Area, Realm, Region } from '@anify/module-contract'
import type { WorldSource } from '@anify/module-contract/check'

type Metadata = { world: object; areas: Area[]; realms: Realm[]; regions: Region[] }

/** A checked world under the ID of a trial. New games start in the realm that is named like the world, so that realm changes its name too. */
export function trialWorld(source: WorldSource, id: string): WorldSource {
  const world = structuredClone(source)
  const renamed = <T>(value: T) => (value === source.worldId ? (id as T) : value)
  for (const { metadata } of Object.values(world.locales)) {
    const { world: about, areas, realms, regions } = metadata as unknown as Metadata
    // Whoever tries it out must get in, even if others may not yet.
    Object.assign(about, { id, available: true })
    for (const place of [...areas, ...regions]) if (place.realmId) place.realmId = renamed(place.realmId)
    for (const realm of realms) Object.assign(realm, { id: renamed(realm.id), connectedRealms: realm.connectedRealms.map(renamed) })
  }
  return { ...world, worldId: id }
}
