import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { createBootTrace, formatBootTrace } from "../src/appkit.ts";

function clock(...readings: number[]) {
  let index = 0;
  return () => readings[Math.min(index++, readings.length - 1)]!;
}

describe("formatBootTrace", () => {
  it("orders rows by start time and right-aligns the numbers", () => {
    const text = formatBootTrace([
      { step: "listen", startMs: 1200.25, durationMs: 40 },
      { step: "autoConfigure", startMs: 100, durationMs: 850.5 },
    ]);
    const lines = text.split("\n");
    assert.equal(lines[0], "boot trace");
    assert.match(lines[1]!, /^step\s+start ms\s+took ms$/);
    assert.match(lines[3]!, /^autoConfigure\s+100\.0\s+850\.5$/);
    assert.match(lines[4]!, /^listen\s+1200\.3\s+40\.0$/);
  });

  it("stays ASCII so logs and terminals render it identically", () => {
    const text = formatBootTrace([{ step: "a", startMs: 0, durationMs: 1 }]);
    assert.equal(/^[\x20-\x7e\n]*$/.test(text), true);
  });
});

describe("createBootTrace", () => {
  it("times awaited steps and records them in start order", async () => {
    const trace = createBootTrace({ enabled: true, now: clock(10, 30, 35, 90) });
    await trace.step("outer", async () => undefined);
    await trace.step("second", async () => undefined);
    assert.deepEqual(trace.rows(), [
      { step: "outer", startMs: 10, durationMs: 20 },
      { step: "second", startMs: 35, durationMs: 55 },
    ]);
  });

  it("records a step that throws and still propagates the error", async () => {
    const trace = createBootTrace({ enabled: true, now: clock(0, 5) });
    await assert.rejects(
      trace.step("failing", () => {
        throw new Error("boom");
      }),
      /boom/,
    );
    assert.deepEqual(trace.rows(), [{ step: "failing", startMs: 0, durationMs: 5 }]);
  });

  it("closes a begin() span once and ignores repeat closes", () => {
    const trace = createBootTrace({ enabled: true, now: clock(1, 4, 9) });
    const end = trace.begin("span");
    end();
    end();
    assert.deepEqual(trace.rows(), [{ step: "span", startMs: 1, durationMs: 3 }]);
  });

  it("records nothing and prints nothing when disabled", async () => {
    const trace = createBootTrace({ enabled: false });
    await trace.step("ignored", async () => undefined);
    const printed: string[] = [];
    trace.report((text) => printed.push(text));
    assert.deepEqual(trace.rows(), []);
    assert.deepEqual(printed, []);
  });

  it("prints the table once, at report time", async () => {
    const trace = createBootTrace({ enabled: true, now: clock(0, 2) });
    await trace.step("only", async () => undefined);
    const printed: string[] = [];
    trace.report((text) => printed.push(text));
    trace.report((text) => printed.push(text));
    assert.equal(printed.length, 1);
    assert.match(printed[0]!, /only/);
  });
});
