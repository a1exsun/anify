// A local estimate from recent completed starts of the same build and mode.
// The loader's bar advances even when no bytes or frames arrive.
export function remaining(samples: number[], elapsed: number) {
  const valid = samples.filter(s => Number.isFinite(s) && s > 0 && s < 180).sort((a, b) => a - b);
  if (valid.length < 2 || valid.at(-1)! > valid[0] * 2) return null;
  const left = valid[Math.floor(valid.length / 2)] - elapsed;
  return left <= 0 ? null : Math.ceil(left / 60);
}

export function loadHistory(key: string, seconds?: number): number[] {
  try {
    const previous = JSON.parse(sessionStorage.getItem(key) ?? '[]');
    const samples = Array.isArray(previous) ? previous.slice(-3).filter(Number.isFinite) : [];
    if (seconds !== undefined) sessionStorage.setItem(key, JSON.stringify([...samples.slice(-2), seconds]));
    return samples;
  } catch { return []; }
}
