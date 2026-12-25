/**
 * SPZ point cloud decimation using spark.js.
 *
 * Provides a reusable interface for reducing the number of Gaussian splat
 * points in an SPZ file while preserving visual quality.
 *
 * Strategy: importance-based selection using alpha (opacity) and scale (size)
 * to keep the most visually significant points.
 *
 * Usage:
 *   import { decimateSpz } from "anify-engine/tools/spz-decimator";
 *   const output = await decimateSpz(inputBytes, { targetPoints: 100_000 });
 */

import { SpzReader, SpzWriter } from "@sparkjsdev/spark";

export interface DecimateOptions {
  /** Target number of points in the output (default: 100_000) */
  targetPoints?: number;
}

export interface DecimateResult {
  /** Gzip-compressed SPZ bytes */
  data: Uint8Array;
  /** Original number of points */
  originalPoints: number;
  /** Output number of points */
  outputPoints: number;
  /** SH degree of the source file */
  shDegree: number;
}

/**
 * Decimate an SPZ buffer to the target number of points.
 *
 * Pass 1: Read alpha + scale via SpzReader callbacks, score each splat by
 *          importance = alpha × max(scaleX, scaleY, scaleZ), select top N.
 * Pass 2: Re-read all attributes, writing only selected splats to SpzWriter.
 *
 * Selected splats are written in original index order to preserve spatial
 * coherence (improves gzip compression ratio).
 */
export async function decimateSpz(
  compressedInput: Uint8Array,
  options: DecimateOptions = {},
): Promise<DecimateResult> {
  const targetPoints = options.targetPoints ?? 100_000;

  // --- Parse header ---
  const reader1 = new SpzReader({ fileBytes: compressedInput });
  await reader1.parseHeader();

  const { numSplats, shDegree } = reader1;

  if (numSplats <= targetPoints) {
    return {
      data: compressedInput,
      originalPoints: numSplats,
      outputPoints: numSplats,
      shDegree,
    };
  }

  // --- Pass 1: Score importance ---
  const alphas = new Float32Array(numSplats);
  const maxScales = new Float32Array(numSplats);

  await reader1.parseSplats(
    undefined, // centerCallback
    (i: number, alpha: number) => { alphas[i] = alpha; },
    undefined, // rgbCallback
    (i: number, sx: number, sy: number, sz: number) => { maxScales[i] = Math.max(sx, sy, sz); },
  );

  const importances = new Float32Array(numSplats);
  for (let i = 0; i < numSplats; i++) {
    importances[i] = alphas[i] * maxScales[i];
  }

  // Select top N by importance
  const indices = Array.from({ length: numSplats }, (_, i) => i);
  indices.sort((a, b) => importances[b] - importances[a]);
  const selected = new Set(indices.slice(0, targetPoints));

  // --- Pass 2: Write selected splats ---
  const writer = new SpzWriter({
    numSplats: targetPoints,
    shDegree,
    fractionalBits: reader1.fractionalBits,
    flagAntiAlias: reader1.flagAntiAlias,
  });

  const reader2 = new SpzReader({ fileBytes: compressedInput });
  await reader2.parseHeader();

  // Map original indices to output indices (preserving order)
  const sortedSelected = [...selected].sort((a, b) => a - b);
  const indexMap = new Map<number, number>();
  sortedSelected.forEach((origIdx, outIdx) => indexMap.set(origIdx, outIdx));

  await reader2.parseSplats(
    (i: number, x: number, y: number, z: number) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setCenter(out, x, y, z);
    },
    (i: number, alpha: number) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setAlpha(out, alpha);
    },
    (i: number, r: number, g: number, b: number) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setRgb(out, r, g, b);
    },
    (i: number, sx: number, sy: number, sz: number) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setScale(out, sx, sy, sz);
    },
    (i: number, qx: number, qy: number, qz: number, qw: number) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setQuat(out, qx, qy, qz, qw);
    },
    (i: number, sh1: Float32Array, sh2?: Float32Array, sh3?: Float32Array) => {
      const out = indexMap.get(i);
      if (out !== undefined) writer.setSh(out, sh1, sh2, sh3);
    },
  );

  const data = await writer.finalize();

  return {
    data,
    originalPoints: numSplats,
    outputPoints: targetPoints,
    shDegree,
  };
}
