/** The link of a draft in Studio: 24 random bytes in base64url. It becomes a part of an address. */
const isDraftId = (value: unknown): value is string => typeof value === 'string' && /^[\w-]{32}$/.test(value);

/** The room or the world that is still being built in Studio and that the player came for. */
interface DraftSearch { room?: string; world?: string }

/** The draft of a link. Without the keys the router would keep the unchecked values. */
export const draftSearch = ({ room, world }: { room?: unknown; world?: unknown }): DraftSearch => ({
  room: isDraftId(room) ? room : undefined,
  world: isDraftId(world) ? world : undefined,
});

/** Whether a login may lead back here. */
export const isDraftPath = (path: string) => /^\/explore\?(room|world)=[\w-]{32}$/.test(path);

/** Where a player goes on who came for a draft; anybody else goes home. */
export const afterOnboarding = ({ room, world }: DraftSearch) => (
  room || world ? { to: '/explore' as const, search: { room, world } } : { to: '/' as const }
);
