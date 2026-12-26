const MAX_ERROR_DETAIL_LENGTH = 240;

/** Engine and Shell answer a sign-in without a verified email with this code. */
export const EMAIL_NOT_VERIFIED = 'EMAIL_NOT_VERIFIED';

export class ApiRequestError extends Error {
  readonly payload: unknown;
  readonly status: number;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = 'ApiRequestError';
    this.payload = payload;
    this.status = status;
  }
}

export class ServerUnreachableError extends Error {}

export function parseApiErrorPayload(rawBody: string): unknown {
  const trimmed = rawBody.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    return trimmed;
  }
}

export function describeApiError(payload: unknown, status: number): string {
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const record = payload as Record<string, unknown>;
    for (const key of ['message', 'error', 'detail']) {
      if (typeof record[key] === 'string' && record[key].trim()) {
        return truncate(record[key].trim());
      }
    }
  }
  if (typeof payload === 'string' && payload.trim()) {
    return truncate(payload.trim());
  }
  return `Request failed with HTTP ${status}.`;
}

function truncate(value: string): string {
  return value.length <= MAX_ERROR_DETAIL_LENGTH
    ? value
    : `${value.slice(0, MAX_ERROR_DETAIL_LENGTH - 1)}…`;
}
