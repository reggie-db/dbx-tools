import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { describe, it } from "node:test";
import type { Pool } from "pg";

import { handlePoolDisconnects } from "../src/pool.ts";

describe("handlePoolDisconnects", () => {
  it("reports a dropped connection once, whether it was checked out or idle", () => {
    const pool = new EventEmitter();
    const errors: string[] = [];
    handlePoolDisconnects(pool as unknown as Pool, (error) => errors.push(error.message));
    const client = new EventEmitter();
    pool.emit("connect", client);

    client.emit("error", new Error("checked out"));
    // pg-pool emits an idle client's error on the client, then on the pool.
    const idle = new Error("idle");
    client.emit("error", idle);
    pool.emit("error", idle, client);

    assert.deepEqual(errors, ["checked out", "idle"]);
  });
});
