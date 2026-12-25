import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TurnDrain } from "../../src/server/turnDrain.js";

beforeEach(() => { vi.useFakeTimers(); });
afterEach(() => { vi.useRealTimers(); });

const drain = (turns: TurnDrain) => {
  const done = vi.fn();
  void turns.drained().then(done);
  return done;
};

it("ends at once without a turn and takes no new one", async () => {
  const turns = new TurnDrain();
  const done = drain(turns);
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalled();
  expect(turns.begin("restore")).toBe(false);
  expect(turns.begin("run")).toBe(false);
});

it("lets a turn that is being restored run and export, even when requests overlap", async () => {
  const turns = new TurnDrain();
  expect(turns.begin("restore")).toBe(true);
  const done = drain(turns);
  turns.expect("run");
  expect(turns.begin("run")).toBe(true);
  turns.end();
  expect(turns.begin("run")).toBe(false);
  turns.expect("export");
  turns.end();
  await vi.advanceTimersByTimeAsync(5_000);
  expect(done).not.toHaveBeenCalled();
  expect(turns.begin("export")).toBe(true);
  await vi.advanceTimersByTimeAsync(60_000);
  expect(done).not.toHaveBeenCalled();
  turns.end();
  await vi.advanceTimersByTimeAsync(0);
  expect(done).toHaveBeenCalled();
});

it("stops waiting for an export that never comes, and does not wait after a failed run", async () => {
  const turns = new TurnDrain();
  turns.begin("run");
  turns.expect("export");
  turns.end();
  const done = drain(turns);
  await vi.advanceTimersByTimeAsync(9_999);
  expect(done).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(done).toHaveBeenCalled();

  const failed = new TurnDrain();
  failed.begin("run");
  const ended = drain(failed);
  failed.end();
  await vi.advanceTimersByTimeAsync(0);
  expect(ended).toHaveBeenCalled();
});
