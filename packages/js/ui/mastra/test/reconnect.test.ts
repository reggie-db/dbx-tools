import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { followWithReconnect } from "../src/support/reconnect.ts";

const lost = () => new TypeError("network error");

/** Follow a scripted run; each entry is how long a connection lasts and how it ends. */
function scripted(connections: Array<{ lasts?: number; error?: Error }>) {
  let clock = 0;
  let opened = 0;
  const controller = new AbortController();
  const done = followWithReconnect(
    async () => {
      const connection = connections[opened++];
      assert.ok(connection, "opened more connections than expected");
      clock += connection.lasts ?? 0;
      if (connection.error) throw connection.error;
    },
    {
      signal: controller.signal,
      isDisconnect: (error) => error instanceof TypeError,
      delaysMs: [0, 0, 0],
      now: () => clock,
    },
  );
  return { done, opened: () => opened };
}

describe("following a background run", () => {
  it("retries when the first new connection fails too", async () => {
    const run = scripted([{ error: lost() }, {}]);
    await run.done;
    assert.equal(run.opened(), 2);
  });

  it("follows a run through any number of capped connections", async () => {
    const capped = { lasts: 600_000, error: lost() };
    const run = scripted([capped, capped, capped, capped, capped, {}]);
    await run.done;
    assert.equal(run.opened(), 6);
  });

  it("gives up after its attempts, and at once when the server refuses", async () => {
    const dead = scripted([{ error: lost() }, { error: lost() }, { error: lost() }]);
    await assert.rejects(dead.done, /network error/);
    assert.equal(dead.opened(), 3);
    const refused = scripted([{ error: new Error("Run not found") }]);
    await assert.rejects(refused.done, /Run not found/);
    assert.equal(refused.opened(), 1);
  });

  it("stops waiting when the user stops the turn", async () => {
    const controller = new AbortController();
    const waiting = followWithReconnect(async () => Promise.reject(lost()), {
      signal: controller.signal,
      isDisconnect: () => {
        // Runs once the wait before the next attempt has started.
        queueMicrotask(() => controller.abort(new Error("stopped")));
        return true;
      },
      delaysMs: [0, 60_000],
    });
    await assert.rejects(waiting, /stopped/);
  });
});
