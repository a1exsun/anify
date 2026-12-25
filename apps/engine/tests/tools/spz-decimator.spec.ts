import { describe, it } from "node:test";
import { strict as assert } from "node:assert";
import { SpzWriter, SpzReader } from "@sparkjsdev/spark";
import { decimateSpz } from "../../src/tools/spz-decimator.ts";

/** Create a test SPZ with N splats of varying importance. */
async function makeTestSpz(numSplats: number): Promise<Uint8Array> {
  const writer = new SpzWriter({ numSplats, shDegree: 0 });
  for (let i = 0; i < numSplats; i++) {
    writer.setCenter(i, i * 1.0, i * 2.0, i * 3.0);
    writer.setAlpha(i, (i + 1) / numSplats);
    writer.setRgb(i, 0.5, 0.5, 0.5);
    writer.setScale(i, 0.01 * (i + 1), 0.01 * (i + 1), 0.01 * (i + 1));
    writer.setQuat(i, 0, 0, 0, 1);
  }
  return writer.finalize();
}

describe("decimateSpz (spark.js)", () => {
  it("returns input unchanged when numSplats <= targetPoints", async () => {
    const input = await makeTestSpz(5);
    const result = await decimateSpz(input, { targetPoints: 10 });
    assert.equal(result.originalPoints, 5);
    assert.equal(result.outputPoints, 5);
    assert.equal(result.shDegree, 0);
  });

  it("decimates to target point count", async () => {
    const input = await makeTestSpz(20);
    const result = await decimateSpz(input, { targetPoints: 10 });
    assert.equal(result.originalPoints, 20);
    assert.equal(result.outputPoints, 10);

    const reader = new SpzReader({ fileBytes: result.data });
    await reader.parseHeader();
    assert.equal(reader.numSplats, 10);
  });

  it("keeps the most important splats (highest alpha * scale)", async () => {
    const input = await makeTestSpz(10);
    const result = await decimateSpz(input, { targetPoints: 3 });

    const reader = new SpzReader({ fileBytes: result.data });
    await reader.parseHeader();
    assert.equal(reader.numSplats, 3);

    const xValues: number[] = [];
    await reader.parseSplats((_, x) => { xValues.push(x); });
    assert.deepEqual(xValues.sort((a, b) => a - b), [7, 8, 9]);
  });

  it("returns Uint8Array as data", async () => {
    const input = await makeTestSpz(20);
    const result = await decimateSpz(input, { targetPoints: 5 });
    assert.ok(result.data instanceof Uint8Array);
  });
});
