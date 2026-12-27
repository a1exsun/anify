import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { parseStage } from "../../../src/game-host/stage.ts";

interface Gltf {
  extensionsUsed: string[];
  scenes: { nodes: number[] }[];
  nodes: { name: string; mesh?: number; children?: number[]; translation?: number[]; rotation?: number[]; scale?: number[] }[];
  meshes: { primitives: { attributes: { POSITION: number }; indices: number; material: number }[] }[];
  accessors: { count: number; min: number[]; max: number[] }[];
  materials: { name: string }[];
}

test("the model has the table and every piece, within the limits of the scene", () => {
  const file = readFileSync(new URL("../model/riichi.glb", import.meta.url));
  parseStage({ type: "anify.game.stage", v: 1, model: new Uint8Array(file).buffer, seats: [] });
  const gltf = JSON.parse(file.toString("utf8", 20, 20 + file.readUInt32LE(12))) as Gltf;
  const roots = gltf.scenes[0]!.nodes.map((index) => gltf.nodes[index]!);
  const tiles = [..."mps"].flatMap((suit) => Array.from({ length: 10 }, (_, n) => `${suit}${n}`)).concat(Array.from({ length: 7 }, (_, n) => `z${n + 1}`), "back");
  assert.deepEqual(roots.map(({ name }) => name).sort(), [...tiles, "place", "riichi-stick", "dealer", "dice"].sort());

  assert.ok(file.length <= 3 * 1024 * 1024);
  assert.ok(gltf.materials.length <= 25);
  assert.deepEqual(gltf.extensionsUsed, ["KHR_lights_punctual"]);
  const triangles = gltf.nodes.flatMap(({ mesh }) => (mesh === undefined ? [] : gltf.meshes[mesh]!.primitives)).reduce((sum, { indices }) => sum + gltf.accessors[indices]!.count / 3, 0);
  assert.ok(triangles <= 100_000);

  for (const { name, mesh, translation, rotation, scale } of roots.filter((root) => root.name !== "place")) {
    const { primitives } = gltf.meshes[mesh!]!;
    assert.deepEqual([translation, rotation, scale], [undefined, undefined, undefined], name);
    assert.deepEqual(primitives.map(({ material }) => gltf.materials[material]!.name), ["tiles"], name); // one draw for all tiles of a kind
    const { min, max } = gltf.accessors[primitives[0]!.attributes.POSITION]!;
    min.forEach((low, axis) => assert.ok(Math.abs(low + max[axis]!) < 1e-6, `${name} is not around its origin`));
    // One step of the layout, .034 wide, 1.35 times as high and .75 times as deep, less 2% between two tiles.
    if (tiles.includes(name)) max.forEach((high, axis) => assert.ok(Math.abs(2 * high - 0.034 * 0.98 * [1, 1.35, 0.75][axis]!) < 1e-6, name));
  }
});
