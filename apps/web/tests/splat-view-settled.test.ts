import assert from 'node:assert/strict';
import test from 'node:test';
import { Matrix4 } from 'three';
import { isSplatViewSettled } from '../src/lib/splatViewSettled.ts';

const options = { sortRadial: true };
test('idle rendering waits for the current scene accumulator to be displayed', () => {
  const active = {};
  const pose = new Matrix4();
  assert.equal(isSplatViewSettled(active, null, pose, options), false);
  assert.equal(isSplatViewSettled(active, { accumulator: {}, viewToWorld: pose }, pose, options), false);
  assert.equal(isSplatViewSettled(active, { accumulator: active, viewToWorld: pose }, pose, options), true);
});

test('a quarter-turn stays awake until the sorted view catches up', () => {
  const active = {};
  const oldPose = new Matrix4();
  const newPose = new Matrix4().makeRotationY(Math.PI / 2);
  assert.equal(isSplatViewSettled(active, { accumulator: active, viewToWorld: oldPose }, newPose, options), false);
  assert.equal(isSplatViewSettled(active, { accumulator: active, viewToWorld: newPose }, newPose, options), true);
});

test('sub-threshold camera jitter does not require a sort Spark will never schedule', () => {
  const active = {};
  const display = { accumulator: active, viewToWorld: new Matrix4() };
  assert.equal(isSplatViewSettled(active, display, new Matrix4().makeTranslation(0.001, 0, 0), options), true);
  assert.equal(isSplatViewSettled(active, display, new Matrix4().makeTranslation(0.02, 0, 0), options), false);
});
