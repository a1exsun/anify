export interface Collaborator {
  userId: string
  email: string
  role: 'editor'
  accountRole: 'admin' | 'member'
  addedAt: string
}
