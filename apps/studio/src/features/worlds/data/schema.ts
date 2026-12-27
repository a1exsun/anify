type WorldRole = 'editor' | 'owner'

export interface World {
  id: string
  name: string
  ownerUid: string
  role: WorldRole
  currentRevision: number
  createdAt: string
  updatedAt: string
  isDefault: boolean
}
