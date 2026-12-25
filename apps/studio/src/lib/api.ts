import { auth } from '../firebase'

const getAuthToken = async (): Promise<string | null> => {
  const user = auth.currentUser
  if (!user) return null
  return user.getIdToken()
}

interface ApiOptions extends RequestInit {
  headers?: Record<string, string>
}

export const api = {
  fetch: async (endpoint: string, options: ApiOptions = {}) => {
    const baseUrl = import.meta.env.VITE_API_URL || 'http://localhost:8787'
    if (!baseUrl) {
      throw new Error('API URL not configured')
    }

    const token = await getAuthToken()

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...options.headers,
    }

    if (token) {
      headers['Authorization'] = `Bearer ${token}`
    }

    const cleanBase = baseUrl.replace(/\/$/, '')
    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`

    const response = await fetch(`${cleanBase}${cleanEndpoint}`, {
      ...options,
      headers,
    })

    if (!response.ok) {
      const errorBody = await response.text().catch(() => 'Unknown error')
      throw new Error(`API Error ${response.status}: ${errorBody}`)
    }

    const contentType = response.headers.get('content-type')
    if (contentType && contentType.includes('application/json')) {
      return response.json()
    }
    return response.text()
  },
}
