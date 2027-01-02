import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/** What the player sets for the scene. This device keeps it, and UE only hears it. */
export interface SceneSettings {
  /** How far the camera turns, from 0.2 to 3. */
  yaw: number;
  pitch: number;
  /** Degrees, from 65 to 105. */
  fov: number;
  invertX: boolean;
  invertY: boolean;
  /** Walk instead of run without a key. */
  walk: boolean;
  quality: 0 | 1 | 2;
  /** Frames a second, 0 without a limit. */
  fps: 0 | 30 | 60 | 120;
  vsync: boolean;
}

const DEFAULTS: SceneSettings = { yaw: 1, pitch: 1, fov: 78, invertX: false, invertY: false, walk: false, quality: 0, fps: 120, vsync: true };

export const useSceneSettings = create(persist<{ settings: SceneSettings }>(() => ({ settings: DEFAULTS }), { name: 'anify-scene-settings' }));

export const setSceneSettings = (change: Partial<SceneSettings>) => useSceneSettings.setState(({ settings }) => ({ settings: { ...settings, ...change } }));
export const resetSceneSettings = () => useSceneSettings.setState({ settings: DEFAULTS });
