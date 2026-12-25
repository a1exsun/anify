// Ordinary builds resolve here. Nothing in this file can be switched on at run time.
// Type checks resolve here too, so every caller has to handle the null.
import type {GameOptions, GamePort} from './game-port.ts';
import type {Overlay, OverlayOptions} from './overlay.ts';

export type {Adapter, Models, Param, Value, Values} from './protocol.ts';

export const mountOverlay = (_: OverlayOptions): Overlay | null => null;
export const connectGame = (_: GameOptions): GamePort | null => null;
