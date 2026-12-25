import assert from 'node:assert/strict';
import test from 'node:test';
import { homeSceneCamera } from '../src/lib/homeSceneCamera.ts';

test('the homepage starts at the exact captured editor eye position and direction', () => {
  const camera = { spawnPosition: { x: 2, y: -1, z: 4 }, spawnRotation: 90, spawnPitch: 30, cameraHeight: 1.5 };
  const { position, target } = homeSceneCamera(camera, 0, 0);
  position.forEach((value, index) => assert.ok(Math.abs(value - [2, 0.5, 4][index]) < 1e-10));
  assert.ok(target[0] < position[0]);
  assert.ok(target[1] > position[1]);
  assert.ok(Math.abs(target[2] - position[2]) < 1e-10);
  const orbited = homeSceneCamera(camera, Math.PI, 0);
  assert.deepEqual(orbited.target, target);
  assert.ok(orbited.position[0] < target[0]);
});

test('auth backgrounds keep their explicit global camera and chat zoom moves toward the pivot', () => {
  assert.deepEqual(homeSceneCamera(null, 0, 0), { position: [0, 0, 1.2], target: [0, 0, 0] });
  assert.ok(homeSceneCamera(null, 0, -0.28).position[2] < 1.2);
});
