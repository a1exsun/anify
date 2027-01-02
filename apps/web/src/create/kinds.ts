import { MapPinned, Sofa, UserRound } from 'lucide-react';

/** Also in place of a picture that is not there. */
export const KIND_ICONS = { room: Sofa, world: MapPinned, character: UserRound };

/** Where each kind begins and has its works. */
export const KIND_PATHS = { character: '/create/characters', room: '/create/scene', world: '/create/world' } as const;
export const GAME_PATH = '/create/game';

/** Every other address under `/create/` is a draft. */
export const isDraftPage = (pathname: string) => pathname.startsWith('/create/') && ![...Object.values(KIND_PATHS), GAME_PATH].includes(pathname as typeof GAME_PATH);
