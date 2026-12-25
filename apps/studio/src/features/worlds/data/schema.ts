type WorldRole = 'editor' | 'owner'

export interface World {
  id: string
  name: string
  ownerUid: string
  role: WorldRole
  currentRevision: number
  publishedRevision: number | null
  createdAt: string
  updatedAt: string
  publishedAt: string | null
  isDefault: boolean
}
