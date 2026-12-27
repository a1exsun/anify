import { useLocation } from '@tanstack/react-router';

/** The class of a panel that lies on the scene of the apartment, or on the room and the bright bubbles of a draft. The look is in index.css. */
export const useOnScene = () => useLocation({ select: ({ pathname }) => pathname === '/explore' || pathname.startsWith('/create/') ? 'on-scene' : '' });
