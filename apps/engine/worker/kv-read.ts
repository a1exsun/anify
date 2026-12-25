const DEFAULT_ATTEMPTS = 3;

function isRetryableKvReadError(error: unknown): boolean {
  return error instanceof Error
    && /KV GET failed:\s*400 Bad Request/i.test(error.message);
}

export async function getKvText(
  kv: KVNamespace,
  key: string,
  options: { attempts?: number } = {},
): Promise<string | null> {
  const attempts = Math.max(1, options.attempts ?? DEFAULT_ATTEMPTS);
  let lastError: unknown;

  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      return await kv.get(key);
    } catch (error) {
      lastError = error;
      if (!isRetryableKvReadError(error) || attempt === attempts) {
        throw error;
      }
    }
  }

  throw lastError;
}
