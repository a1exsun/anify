import type { SceneConfig } from '../types/world-metadata';
import { HOME_GAUSS_ORBIT_PIVOT, HOME_GAUSS_ORBIT_RADIUS } from './homeGaussCameraDefaults.ts';

export type HomeSceneCamera = Pick<SceneConfig, 'spawnPosition' | 'spawnRotation' | 'spawnPitch' | 'cameraHeight'>;

/** Preserve the editor's eye pose while applying the homepage's relative orbit. */
export function homeSceneCamera(camera: HomeSceneCamera | null, orbit: number, zoom: number) {
  const yaw = (camera?.spawnRotation ?? 0) * Math.PI / 180;
  const pitch = (camera?.spawnPitch ?? 0) * Math.PI / 180;
  const radius = HOME_GAUSS_ORBIT_RADIUS;
  const cosPitch = Math.cos(pitch);
  const target: [number, number, number] = camera ? [
    camera.spawnPosition.x - Math.sin(yaw) * cosPitch * radius,
    camera.spawnPosition.y + (camera.cameraHeight ?? 0) + Math.sin(pitch) * radius,
    camera.spawnPosition.z - Math.cos(yaw) * cosPitch * radius,
  ] : [HOME_GAUSS_ORBIT_PIVOT.x, HOME_GAUSS_ORBIT_PIVOT.y, HOME_GAUSS_ORBIT_PIVOT.z];
  const distance = radius + zoom;
  const position: [number, number, number] = [
    target[0] + Math.sin(yaw + orbit) * cosPitch * distance,
    target[1] - Math.sin(pitch) * distance,
    target[2] + Math.cos(yaw + orbit) * cosPitch * distance,
  ];
  return { position, target };
}
