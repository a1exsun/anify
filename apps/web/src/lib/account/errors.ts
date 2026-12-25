export type AccountErrorCode =
  | 'email-in-use'
  | 'email-unverified'
  | 'expired-oob-code'
  | 'invalid-credentials'
  | 'invalid-email'
  | 'invalid-oob-code'
  | 'offline'
  | 'rate-limited'
  | 'redemption-code-invalid'
  | 'redemption-code-required'
  | 'redemption-code-used'
  | 'service-unavailable'
  | 'session-clear-failed'
  | 'timeout'
  | 'unauthorized'
  | 'upstream-failed'
  | 'usage-unavailable'
  | 'user-not-found'
  | 'weak-password';

export class AccountOperationError extends Error {
  readonly code: string;
  readonly cause?: unknown;
  readonly status?: number;

  constructor(code: string, message?: string, options?: { cause?: unknown; status?: number }) {
    super(message ?? code);
    this.name = 'AccountOperationError';
    this.code = code;
    this.cause = options?.cause;
    this.status = options?.status;
  }
}

export function normalizeAccountOperationError(
  error: unknown,
  mappings: Record<string, string>,
  fallbackCode: string,
): AccountOperationError {
  if (error instanceof AccountOperationError) {
    return error;
  }

  const rawCode = typeof error === 'object' && error !== null && 'code' in error
    ? String((error as { code?: unknown }).code)
    : undefined;
  const code = rawCode ? (mappings[rawCode] ?? fallbackCode) : fallbackCode;
  const message = error instanceof Error ? error.message : String(error ?? fallbackCode);

  return new AccountOperationError(code, message, { cause: error });
}

export class AccountError extends AccountOperationError {
  declare readonly code: AccountErrorCode;

  constructor(
    code: AccountErrorCode,
    message: string,
    options?: { cause?: unknown; status?: number },
  ) {
    super(code, message, options);
    this.name = 'AccountError';
  }
}

export function isAccountError(error: unknown): error is AccountError {
  return error instanceof AccountError;
}

export function getAccountErrorCode(error: unknown): string | undefined {
  if (error instanceof AccountOperationError) {
    return error.code;
  }

  if (error && typeof error === 'object' && 'code' in error && typeof (error as { code?: unknown }).code === 'string') {
    return (error as { code: string }).code;
  }

  return undefined;
}
