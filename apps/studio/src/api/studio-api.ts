import { auth } from '@/firebase'

const DEFAULT_STUDIO_API_URL = 'https://studio.preview.anify.ai'

export class StudioApiError extends Error {
  readonly status: number
  readonly issues: string[]

  constructor(status: number, message: string, issues: string[] = []) {
    super([message, ...issues].join('\n'))
    this.name = 'StudioApiError'
    this.status = status
    this.issues = issues
  }
}

function apiBaseUrl(): string {
  const configured = import.meta.env.VITE_STUDIO_API_URL?.trim()
  return (configured || DEFAULT_STUDIO_API_URL).replace(/\/$/, '')
}

export async function studioApi<T>(
  path: string,
  init: RequestInit = {}
): Promise<T> {
  const user = auth.currentUser
  if (!user) throw new StudioApiError(401, 'Sign in is required')

  const token = await user.getIdToken()
  const response = await fetch(`${apiBaseUrl()}${path}`, {
    ...init,
    headers: {
      Authorization: `Bearer ${token}`,
      // The browser adds the multipart boundary of a form itself.
      ...(init.body && !(init.body instanceof FormData)
        ? { 'Content-Type': 'application/json' }
        : {}),
      ...init.headers,
    },
  }).catch(() => {
    throw new Error('Studio cannot be reached. Check your connection.')
  })

  if (response.status === 204) return undefined as T

  const payload = (await response.json().catch(() => ({}))) as {
    error?: string
    issues?: string[]
  }
  if (!response.ok) {
    throw new StudioApiError(
      response.status,
      payload.error || `Studio API request failed (${response.status})`,
      payload.issues
    )
  }
  return payload as T
}
