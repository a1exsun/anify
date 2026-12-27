/** The link of a room draft in Studio: 24 random bytes in base64url. It becomes a part of an address. */
export const isDraftId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{32}$/.test(value);

/** Whether a login may lead back here. */
export const isDraftPath = (path: string) => path.startsWith('/explore?room=') && isDraftId(path.slice('/explore?room='.length));
