export function hasMinimumTokenValidity(
  token: string,
  minimumValidityMs: number,
  nowMs: number = Date.now(),
): boolean {
  const payloadSegment = token.split('.')[1];
  if (!payloadSegment) return false;

  try {
    const normalized = payloadSegment.replace(/-/g, '+').replace(/_/g, '/');
    const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '=');
    const payload = JSON.parse(atob(padded)) as { exp?: unknown };
    return typeof payload.exp === 'number'
      && Number.isFinite(payload.exp)
      && payload.exp * 1000 >= nowMs + minimumValidityMs;
  } catch {
    return false;
  }
}
