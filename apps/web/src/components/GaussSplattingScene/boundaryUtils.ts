import type { BoundaryConfig, Wall, WallConfig } from "./types";

/**
 * Convert boundary points to wall configuration.
 * Each consecutive pair of points becomes a wall segment.
 */
export function boundaryToWalls(boundary: BoundaryConfig): WallConfig {
  const { floorY, points, wallHeight } = boundary;
  const walls: Wall[] = [];

  if (points.length < 2) {
    return { defaultHeight: wallHeight, floorY, walls: [] };
  }

  for (let i = 0; i < points.length; i++) {
    const start = points[i];
    const end = points[(i + 1) % points.length];

    walls.push({
      end: [end.x, end.z],
      id: `wall_${i}`,
      start: [start.x, start.z],
    });
  }

  return { defaultHeight: wallHeight, floorY, walls };
}
