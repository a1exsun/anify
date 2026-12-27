import { useLocation } from '@tanstack/react-router';

/** The class of a panel that lies on the scene of the apartment. The look is in index.css. */
export const useOnScene = () => useLocation({ select: ({ pathname }) => pathname === '/explore' ? 'on-scene' : '' });
