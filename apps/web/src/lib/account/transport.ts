import { auth } from '@/firebase';
import { getApiBaseUrl } from '@/lib/server-url';

import { AccountError, type AccountErrorCode } from './errors';

interface AccountApiRequestOptions {
  method?: 'GET' | 'POST';
  path: string;
  body?: unknown;
}

interface ErrorBody {
  code?: string;
  error?: string;
  message?: string;
}

function mapErrorCode(raw: string | undefined, fallback: AccountErrorCode): AccountErrorCode {
  switch (raw) {
    case 'unauthorized':
      return 'unauthorized';
    case 'usage-unavailable':
      return 'usage-unavailable';
    case 'code-invalid':
      return 'redemption-code-invalid';
    case 'code-missing':
      return 'redemption-code-required';
    case 'code-used':
      return 'redemption-code-used';
    default:
      return fallback;
  }
}

function inferFallbackCode(status: number): AccountErrorCode {
  if (status === 401 || status === 403) return 'unauthorized';
  if (status === 404) return 'upstream-failed';
  if (status >= 500) return 'service-unavailable';
  return 'upstream-failed';
}

const ACCOUNT_API_TIMEOUT_MS = 8000;

async function buildHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  const user = auth.currentUser;

  if (!user) {
    throw new AccountError('unauthorized', 'Authentication is required.');
  }

  const token = await user.getIdToken();
  headers.Authorization = `Bearer ${token}`;
  return headers;
}

export async function requestAccountApi<T>(options: AccountApiRequestOptions): Promise<T> {
  const method = options.method ?? 'GET';
  const headers = await buildHeaders();
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), ACCOUNT_API_TIMEOUT_MS);
  let response: Response;

  try {
    response = await fetch(`${getApiBaseUrl()}${options.path}`, {
      method,
      headers,
      body: options.body === undefined ? undefined : JSON.stringify(options.body),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timeout);

    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new AccountError('timeout', 'Account service request timed out.');
    }

    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new AccountError('offline', 'You appear to be offline.');
    }

    throw new AccountError('service-unavailable', 'Account service is temporarily unavailable.', { cause: error });
  }

  clearTimeout(timeout);

  if (!response.ok) {
    const rawBody = await response.text().catch(() => '');
    let parsed: ErrorBody | null = null;

    if (rawBody) {
      try {
        parsed = JSON.parse(rawBody) as ErrorBody;
      } catch {
        parsed = null;
      }
    }

    const fallbackCode = inferFallbackCode(response.status);
    throw new AccountError(
      mapErrorCode(parsed?.code ?? parsed?.error, fallbackCode),
      parsed?.message ?? (rawBody || `Account API request failed with status ${response.status}.`),
      { status: response.status },
    );
  }

  if (response.status === 204) {
    return null as T;
  }

  const text = await response.text().catch(() => '');
  if (!text) {
    return null as T;
  }

  try {
    return JSON.parse(text) as T;
  } catch {
    return text as T;
  }
}
