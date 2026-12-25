const SAFE_SCOPE = /[^A-Za-z0-9._:-]+/gu;

export function createIdempotencyKey(scope: string): string {
  const normalizedScope = scope.replace(SAFE_SCOPE, "-").replace(/^-+|-+$/gu, "").slice(0, 48);
  const prefix = normalizedScope || "web";
  return `${prefix}:${crypto.randomUUID()}`;
}
