import { utils } from '@sparkjsdev/spark';
import type { Matrix4 } from 'three';

/** Use Spark's own sorting thresholds so idle rendering neither stops early nor spins forever. */
export function isSplatViewSettled(
  active: unknown,
  display: { accumulator: unknown; viewToWorld: Matrix4 } | null,
  camera: Matrix4,
  view: { sortDistance?: number; sortCoorient?: boolean; sortRadial: boolean },
): boolean {
  return !!display && display.accumulator === active && utils.withinCoorientDist({
    matrix1: camera,
    matrix2: display.viewToWorld,
    maxDistance: view.sortDistance ?? 0.01,
    minCoorient: (view.sortCoorient ?? view.sortRadial) ? 0.99 : 0.999,
  });
}
