export type Version = { version: string; commit: string; dirty: boolean }

export function parseVersion(value: unknown): Version {
  if (typeof value === 'object' && value !== null && 'version' in value && 'commit' in value && 'dirty' in value) {
    const { version, commit, dirty } = value
    if (typeof version === 'string' && typeof commit === 'string' && typeof dirty === 'boolean'
      && /^\d+\.\d+\.\d+$/.test(version) && /^([0-9a-f]{40}|unknown)$/.test(commit)) return { version, commit, dirty }
  }
  throw new Error('Invalid version file')
}

export function sameBuild(a: Version, b: Version): boolean {
  return a.version === b.version && a.commit === b.commit && a.dirty === b.dirty
}
