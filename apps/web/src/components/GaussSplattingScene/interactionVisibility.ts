import type { WallConfig } from "./types";

const INTERSECTION_EPSILON = 1e-4;

function crossXZ(ax: number, az: number, bx: number, bz: number): number {
  return ax * bz - az * bx;
}

export function isInteractionPointOccluded(
  cameraPosition: { x: number; y: number; z: number },
  pointPosition: readonly [number, number, number],
  wallConfig?: WallConfig,
): boolean {
  if (!wallConfig || wallConfig.walls.length === 0) {
    return false;
  }

  const [pointX, pointY, pointZ] = pointPosition;
  const rayX = pointX - cameraPosition.x;
  const rayZ = pointZ - cameraPosition.z;

  if (Math.abs(rayX) < INTERSECTION_EPSILON && Math.abs(rayZ) < INTERSECTION_EPSILON) {
    return false;
  }

  for (const wall of wallConfig.walls) {
    const wallX = wall.end[0] - wall.start[0];
    const wallZ = wall.end[1] - wall.start[1];
    const denominator = crossXZ(rayX, rayZ, wallX, wallZ);

    if (Math.abs(denominator) < INTERSECTION_EPSILON) {
      continue;
    }

    const offsetX = wall.start[0] - cameraPosition.x;
    const offsetZ = wall.start[1] - cameraPosition.z;
    const rayProgress = crossXZ(offsetX, offsetZ, wallX, wallZ) / denominator;
    const wallProgress = crossXZ(offsetX, offsetZ, rayX, rayZ) / denominator;

    if (rayProgress <= INTERSECTION_EPSILON || rayProgress >= 1 - INTERSECTION_EPSILON) {
      continue;
    }

    if (wallProgress < -INTERSECTION_EPSILON || wallProgress > 1 + INTERSECTION_EPSILON) {
      continue;
    }

    const intersectionY = cameraPosition.y + (pointY - cameraPosition.y) * rayProgress;
    const wallTopY = wallConfig.floorY + (wall.height ?? wallConfig.defaultHeight);

    if (intersectionY >= wallConfig.floorY - INTERSECTION_EPSILON && intersectionY <= wallTopY + INTERSECTION_EPSILON) {
      return true;
    }
  }

  return false;
}
