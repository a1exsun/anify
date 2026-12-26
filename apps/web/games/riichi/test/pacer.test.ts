import assert from "node:assert/strict";
import test from "node:test";
import { Pacer } from "../src/pacer.ts";

test("pausing freezes the single pending step and resuming never catches up", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ran: number[] = [];
  const pacer = new Pacer();
  const loop = () => { ran.push(1); pacer.after(100, loop); };
  pacer.after(100, loop);
  t.mock.timers.tick(100);
  t.mock.timers.tick(100);
  t.mock.timers.tick(50);
  assert.equal(ran.length, 2);
  pacer.setPaused(true);
  pacer.setPaused(true);
  t.mock.timers.tick(100000);
  assert.equal(ran.length, 2);
  pacer.setPaused(false);
  pacer.setPaused(false);
  t.mock.timers.tick(99);
  assert.equal(ran.length, 2, "full delay again");
  t.mock.timers.tick(1);
  assert.equal(ran.length, 3);
  pacer.setPaused(true);
  pacer.after(0, loop);
  t.mock.timers.tick(1000);
  assert.equal(ran.length, 3, "work scheduled while paused also waits");
  pacer.clear();
  pacer.setPaused(false);
  t.mock.timers.tick(1000);
  assert.equal(ran.length, 3);
});

test("a new step replaces the waiting one, and no step runs twice or after clear", (t) => {
  t.mock.timers.enable({ apis: ["setTimeout"] });
  const ran: string[] = [];
  const pacer = new Pacer();
  pacer.after(100, () => ran.push("old"));
  pacer.after(100, () => ran.push("new"));
  t.mock.timers.tick(200);
  pacer.setPaused(true);
  pacer.setPaused(false);
  t.mock.timers.tick(200);
  pacer.after(100, () => ran.push("cleared"));
  pacer.clear();
  t.mock.timers.tick(200);
  assert.deepEqual(ran, ["new"]);
});
