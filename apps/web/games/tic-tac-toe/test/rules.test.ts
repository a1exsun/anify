import assert from "node:assert/strict";
import test from "node:test";
import { checkRoom } from "../../../../../packages/module-contract/src/check-room.ts";
import { model } from "../../stage.ts";
import { type Board, emptyCells, reply, winner } from "../src/rules.ts";

const board = (text: string): Board => [...text].map((mark) => (mark === "." ? null : mark as "x" | "o"));

test("the computer wins before it stops the player, and otherwise takes the middle", () => {
  assert.equal(reply(board("oo.xx....")), 2);
  assert.equal(reply(board("xx..o....")), 2);
  assert.equal(reply(board("x........")), 4);
  assert.equal(winner(board("x..x..x..")), "x");
  assert.equal(winner(board("xoxxoxoxo")), null);
});

test("every game ends, whatever the player does", () => {
  const play = (now: Board): void => {
    if (winner(now) || !emptyCells(now).length) return;
    for (const cell of emptyCells(now)) {
      const mine = now.with(cell, "x");
      if (winner(mine) || !emptyCells(mine).length) continue;
      const answer = reply(mine);
      assert.equal(mine[answer], null);
      play(mine.with(answer, "o"));
    }
  };
  play(board("........."));
});

test("a model of boxes is a glb that the scene can load", () => {
  const glb = new Uint8Array(model({
    place: [{ size: [2, 0.1, 2], at: [0, -0.05, 0], color: "#804020" }],
    piece: [{ size: [0.1, 0.1, 0.02], at: [0, 1, 0], lean: 45, color: "#ffffff" }],
  }));
  const room = { schemaVersion: 1, id: "test", place: { type: "town" }, name: { zh: "a", en: "a" }, description: { zh: "a", en: "a" }, author: "a", spawn: { position: [0, 0, 0], yaw: 0 } };
  assert.deepEqual(checkRoom(room, glb), []);
});
