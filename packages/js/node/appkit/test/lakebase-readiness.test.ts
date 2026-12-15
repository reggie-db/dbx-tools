import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  LakebaseReadinessError,
  waitUntilLakebaseConnectable,
  type LakebaseEndpointState,
  type LakebaseReadinessDependencies,
} from "../src/lakebase-readiness.ts";

describe("Lakebase endpoint readiness", () => {
  it("retries a failed PostgreSQL probe and resolves when the endpoint wakes", async () => {
    let attempts = 0;
    let now = 0;
    const delays: number[] = [];
    const dependencies: LakebaseReadinessDependencies = {
      now: () => now,
      probe: async () => {
        attempts += 1;
        if (attempts < 3) throw new Error("connection timeout");
      },
      endpointState: async () => ({ currentState: "IDLE", pendingState: "ACTIVE" }),
      delay: async (attempt) => {
        delays.push(attempt);
        now += 1;
      },
    };

    await waitUntilLakebaseConnectable(
      { endpoint: "projects/demo/branches/production/endpoints/primary", host: "db.example" },
      dependencies,
      { budgetMs: 10, probeTimeoutMs: 5 },
    );

    assert.equal(attempts, 3);
    assert.deepEqual(delays, [0, 1]);
  });

  it("fails with endpoint state and an actionable diagnosis when the budget expires", async () => {
    let now = 0;
    let attempts = 0;
    let state: LakebaseEndpointState = { currentState: "IDLE", pendingState: "ACTIVE" };
    const dependencies: LakebaseReadinessDependencies = {
      now: () => now,
      probe: async () => {
        attempts += 1;
        throw new Error("Connection terminated due to connection timeout");
      },
      endpointState: async () => state,
      delay: async () => {
        now = 20;
        state = { currentState: "IDLE", pendingState: "ACTIVE" };
      },
    };

    await assert.rejects(
      waitUntilLakebaseConnectable(
        { endpoint: "projects/demo/branches/production/endpoints/primary", host: "db.example" },
        dependencies,
        { budgetMs: 10, probeTimeoutMs: 5 },
      ),
      (error: unknown) => {
        assert.ok(error instanceof LakebaseReadinessError);
        assert.equal(error.currentState, "IDLE");
        assert.equal(error.pendingState, "ACTIVE");
        assert.equal(error.attempts, attempts);
        assert.match(error.message, /projects\/demo\/branches\/production\/endpoints\/primary/);
        assert.match(error.message, /db\.example/);
        assert.match(error.message, /PostgreSQL authentication/);
        assert.match(error.message, /DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS/);
        return true;
      },
    );
  });

  it("fails immediately when endpoint state is terminal", async () => {
    let attempts = 0;
    const dependencies: LakebaseReadinessDependencies = {
      now: () => 0,
      probe: async () => {
        attempts += 1;
        throw new Error("connection timeout");
      },
      endpointState: async () => ({ currentState: "DELETING", pendingState: "DELETED" }),
      delay: async () => {
        throw new Error("must not delay");
      },
    };

    await assert.rejects(
      waitUntilLakebaseConnectable(
        { endpoint: "projects/demo/branches/production/endpoints/primary", host: "db.example" },
        dependencies,
        { budgetMs: 10, probeTimeoutMs: 5 },
      ),
      (error: unknown) => {
        assert.ok(error instanceof LakebaseReadinessError);
        assert.equal(error.currentState, "DELETING");
        assert.equal(error.pendingState, "DELETED");
        assert.match(error.message, /terminal state/);
        assert.equal(attempts, 1);
        return true;
      },
    );
  });

  it("propagates cancellation without starting another attempt", async () => {
    const controller = new AbortController();
    let attempts = 0;
    const reason = new Error("startup cancelled");
    const dependencies: LakebaseReadinessDependencies = {
      now: () => 0,
      probe: async () => {
        attempts += 1;
        throw new Error("connection timeout");
      },
      delay: async () => controller.abort(reason),
    };

    await assert.rejects(
      waitUntilLakebaseConnectable(
        { host: "db.example" },
        dependencies,
        { budgetMs: 100, probeTimeoutMs: 5 },
        controller.signal,
      ),
      reason,
    );
    assert.equal(attempts, 1);
  });

  it("honors a zero configured budget as the explicit disable value", async () => {
    const previous = process.env.DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS;
    process.env.DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS = "0";
    try {
      const { lakebaseReadyBudgetMs } = await import("../src/lakebase-readiness.ts");
      assert.equal(lakebaseReadyBudgetMs(), 0);
    } finally {
      if (previous === undefined) delete process.env.DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS;
      else process.env.DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS = previous;
    }
  });
});
