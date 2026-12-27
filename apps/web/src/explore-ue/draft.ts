/** The link of a room draft in Studio: 24 random bytes in base64url. It becomes a part of an address. */
const isDraftId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{32}$/.test(value);

/** The room of a link. Without the key the router would keep the unchecked value. */
export const draftSearch = ({ room }: { room?: unknown }): { room?: string } => ({ room: isDraftId(room) ? room : undefined });

/** Whether a login may lead back here. */
export const isDraftPath = (path: string) => path.startsWith('/explore?room=') && isDraftId(path.slice('/explore?room='.length));
