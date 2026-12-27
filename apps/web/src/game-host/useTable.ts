import { useStore } from 'zustand';

import { hostStore } from './runtime.ts';

/** The game that is played at the table of the scene, which shows it and reports to it. */
export const useTable = () => useStore(hostStore, ({ activity }) => activity?.table);
