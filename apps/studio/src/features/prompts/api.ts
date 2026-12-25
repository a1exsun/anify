import { studioApi } from '@/api/studio-api'

export type PromptDocument = {
  id: string
  title: string
  category: 'host' | 'gm' | 'character' | 'media' | 'engine'
  content: string
  filePath: string | null
  variables: string[]
}
export type PromptState = {
  revision: number
  publishedRevision: number
  publishedHash: string
  documents: PromptDocument[]
}
const base = '/api/admin/prompts'
export const promptsApi = {
  load: () => studioApi<PromptState>(`${base}/state`),
  save: (expectedRevision: number, documents: PromptDocument[]) =>
    studioApi<{ revision: number; documents: PromptDocument[] }>(
      `${base}/state`,
      {
        method: 'PUT',
        body: JSON.stringify({ expectedRevision, documents }),
      }
    ),
  publish: (expectedRevision: number) =>
    studioApi<{ revision: number; hash: string }>(`${base}/publish`, {
      method: 'POST',
      body: JSON.stringify({ expectedRevision }),
    }),
  history: () =>
    studioApi<{
      revisions: Array<{
        revision: number
        created_at: string
        created_by: string
      }>
    }>(`${base}/history`),
  revision: (revision: number) =>
    studioApi<{ documents: PromptDocument[] }>(`${base}/history/${revision}`),
}
