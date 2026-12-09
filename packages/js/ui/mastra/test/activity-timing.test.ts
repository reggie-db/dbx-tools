import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ActivityTimingProjection } from "../src/react/_activity-timing.ts";
import { thoughtActivityItem } from "../src/react/_thought-activity.tsx";

const running = (id: string, execution = true) => ({ id, running: true, execution });
const ended = (id: string) => ({ id, running: false, execution: true });
describe("activity timing evidence", () => {
  it("never starts a clock on history/remount or queued/approval evidence", () => {
    const clock = new ActivityTimingProjection();
    clock.observe([running("history")], true, 10);
    clock.observe([running("history"), running("queued", false)], true, 100);
    assert.equal(clock.elapsed("history", 1000), undefined);
    assert.equal(clock.elapsed("queued", 1000), undefined);
    assert.equal(clock.ticking, false);
    clock.observe([running("history"), running("queued")], true, 1000);
    assert.equal(clock.elapsed("queued", 4000), 3000);
  });
  it("tracks independent live starts and freezes on errors/cancel/parent termination", () => {
    const clock = new ActivityTimingProjection();
    clock.observe([], true, 0);
    clock.observe([running("first")], true, 10);
    clock.observe([running("first"), running("second")], true, 1010);
    assert.equal(clock.elapsed("first", 3010), 3000);
    assert.equal(clock.elapsed("second", 3010), 2000);
    clock.observe([ended("first"), running("second")], true, 3010);
    assert.equal(clock.elapsed("first", 9999), 3000);
    clock.observe([ended("first"), running("second")], false, 4010);
    assert.equal(clock.elapsed("second", 9999), 3000);
    assert.equal(clock.ticking, false);
  });
  it("rejects invalid clocks and removes no-longer-projected entries", () => {
    const clock = new ActivityTimingProjection();
    clock.observe([], true, 0);
    clock.observe([running("a")], true, 100);
    for (const now of [-1, NaN, Infinity]) clock.observe([ended("a")], false, now);
    assert.equal(clock.elapsed("a", 99), undefined);
    assert.equal(clock.elapsed("a", Infinity), undefined);
    clock.observe([], false, 200);
    assert.equal(clock.elapsed("a", 500), undefined);
  });
  it("uses the turn's native browser lifecycle instead of summing overlapping child clocks", () => {
    const clock = new ActivityTimingProjection();
    const stamp = {
      createdAt: "2026-12-09T12:00:00.000Z",
    };
    clock.observe([], true, 100, stamp, Date.parse(stamp.createdAt) + 1000);
    assert.equal(clock.elapsed(undefined, 3_100), 4_000);
    clock.observe(
      [running("first"), running("second")],
      true,
      3_100,
      stamp,
      Date.parse(stamp.createdAt) + 4_000,
    );
    assert.equal(clock.elapsed("first", 3_100), 0);
    assert.equal(clock.elapsed("second", 3_100), 0);
    assert.equal(clock.elapsed(undefined, 3_100), 4_000);
    clock.observe(
      [ended("first"), ended("second")],
      false,
      5_100,
      { ...stamp, completedAt: "2026-12-09T12:00:05.000Z" },
      Date.parse(stamp.createdAt) + 6_000,
    );
    assert.equal(clock.elapsed(undefined, 9_100), 5_000);
    assert.equal(clock.running(), false);
  });
  it("omits unavailable historical turn timing and freezes an observed live transition", () => {
    const clock = new ActivityTimingProjection();
    clock.observe([running("history")], false, 100);
    assert.equal(clock.elapsed(undefined, 500), undefined);
    clock.observe([], true, 600);
    assert.equal(clock.elapsed(undefined, 1_600), 1_000);
    clock.observe([], false, 1_700);
    assert.equal(clock.elapsed(undefined, 9_000), 1_100);
  });
  it("does not freeze an active turn at an earlier assistant segment's completion", () => {
    const clock = new ActivityTimingProjection();
    const createdAt = "2026-12-09T12:00:00.000Z";
    const completedAt = "2026-12-09T12:00:01.000Z";
    clock.observe([], true, 2_000, { createdAt, completedAt }, Date.parse(createdAt) + 2_000);
    assert.equal(clock.running(), true);
    assert.equal(clock.elapsed(undefined, 4_000), 4_000);
    clock.observe(
      [],
      false,
      5_000,
      { createdAt, completedAt: "2026-12-09T12:00:04.000Z" },
      Date.parse(createdAt) + 5_000,
    );
    assert.equal(clock.elapsed(undefined, 9_000), 4_000);
    assert.equal(clock.running(), false);
  });
  it("uses the existing duration formatter without duplicate thought timers", () => {
    for (const variant of ["thinking", "reasoning"] as const) {
      const past = variant === "thinking" ? "Thought" : "Reasoned";
      for (const duration of [undefined, -1, NaN, 0, 999]) {
        assert.equal(
          thoughtActivityItem("a", { variant, text: "Native" }, "complete", "auto", duration).title,
          past,
        );
      }
      assert.equal(
        thoughtActivityItem("a", { variant, text: "Native" }, "complete", "auto", 1000).title,
        `${past} for 1s`,
      );
      const item = thoughtActivityItem("a", { variant, text: "Native" }, "complete", "auto", 3000);
      assert.equal(item.title, `${past} for 3s`);
      assert.equal(item.elapsed, undefined);
    }
  });
});
