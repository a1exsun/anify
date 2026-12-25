'use client'

import * as React from 'react'
import type { World } from '@/features/worlds/data/schema'
import { useWorldsQuery } from '@/features/worlds/hooks/use-worlds'

type WorldContextType = {
  worlds: World[]
  ownedWorlds: World[]
  collaboratingWorlds: World[]
  isLoading: boolean
  activeWorldId: string | null
  activeWorld: World | undefined
  setActiveWorldId: (id: string | null) => void
}

const WorldContext = React.createContext<WorldContextType | null>(null)
const ACTIVE_WORLD_KEY = 'anify-studio-active-world'

export function WorldProvider({ children }: { children: React.ReactNode }) {
  const { data: worlds = [], isLoading, isSuccess } = useWorldsQuery()
  const [activeWorldId, setActiveWorldIdState] = React.useState<string | null>(
    () => localStorage.getItem(ACTIVE_WORLD_KEY)
  )

  React.useEffect(() => {
    // Until the list loads, keep the stored selection instead of switching worlds.
    if (!isSuccess) return
    if (worlds.length === 0) {
      setActiveWorldIdState(null)
      return
    }
    if (!worlds.some((world) => world.id === activeWorldId)) {
      setActiveWorldIdState(worlds[0].id)
    }
  }, [activeWorldId, isSuccess, worlds])

  const setActiveWorldId = React.useCallback((id: string | null) => {
    setActiveWorldIdState(id)
    if (id) localStorage.setItem(ACTIVE_WORLD_KEY, id)
    else localStorage.removeItem(ACTIVE_WORLD_KEY)
  }, [])

  const ownedWorlds = worlds.filter((world) => world.role === 'owner')
  const collaboratingWorlds = worlds.filter((world) => world.role === 'editor')

  return (
    <WorldContext.Provider
      value={{
        worlds,
        ownedWorlds,
        collaboratingWorlds,
        isLoading,
        activeWorldId,
        activeWorld: worlds.find((world) => world.id === activeWorldId),
        setActiveWorldId,
      }}
    >
      {children}
    </WorldContext.Provider>
  )
}

export function useWorld() {
  const context = React.useContext(WorldContext)
  if (!context) throw new Error('useWorld must be used within a WorldProvider')
  return context
}
