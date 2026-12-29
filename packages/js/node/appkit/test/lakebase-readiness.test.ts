import { mock, spyOn } from "bun:test";
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import * as appkit from "@databricks/appkit";
import * as databricks from "@dbx-tools/databricks";
import {
  defaultLakebaseReadinessDependencies,
  LakebaseReadinessError,
  waitUntilLakebaseConnectable,
  type LakebaseEndpointState,
  type LakebaseReadinessDependencies,
} from "../src/lakebase-readiness.ts";

/** Keeps fake-clock tests independent of real timers. */
const neverExpires = () => new AbortController().signal;

/** A dependency that never settles and ignores its signal. */
const hang = <T>() => new Promise<T>(() => undefined);

/** Controlled deadline signals, keyed by the requested duration. */
const controlledTimeouts = () => {
  const controllers = new Map<number, AbortController>();
  return {
    timeout: (ms: number) => {
      const controller = new AbortController();
      controllers.set(ms, controller);
      return controller.signal;
    },
    expire: (ms: number) =>
      controllers.get(ms)!.abort(new DOMException("deadline", "TimeoutError")),
  };
};

describe("Lakebase endpoint readiness", () => {
  it("retries a failed PostgreSQL probe and resolves when the endpoint wakes", async () => {
    let attempts = 0;
    let now = 0;
    const delays: number[] = [];
    const dependencies: LakebaseReadinessDependencies = {
      timeout: neverExpires,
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
      timeout: neverExpires,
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
        assert.match(error.message, /handshake and SELECT 1 not confirmed/);
        assert.match(error.message, /DBX_TOOLS_APPKIT_LAKEBASE_READY_TIMEOUT_MS/);
        return true;
      },
    );
  });

  it("fails immediately when endpoint state is terminal", async () => {
    let attempts = 0;
    const dependencies: LakebaseReadinessDependencies = {
      timeout: neverExpires,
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
      timeout: neverExpires,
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

  it("aborts an in-flight endpoint state lookup when the caller cancels", async () => {
    const controller = new AbortController();
    const reason = new Error("startup cancelled");
    let lookupSignal: AbortSignal | undefined;
    let entered!: () => void;
    const started = new Promise<void>((resolve) => {
      entered = resolve;
    });
    const dependencies: LakebaseReadinessDependencies = {
      now: () => 0,
      timeout: neverExpires,
      probe: async () => {
        throw new Error("connection timeout");
      },
      endpointState: (signal) => {
        lookupSignal = signal;
        entered();
        return hang();
      },
      delay: async () => assert.fail("must not delay"),
    };

    const waiting = waitUntilLakebaseConnectable(
      { host: "db.example" },
      dependencies,
      { budgetMs: 100, probeTimeoutMs: 5 },
      controller.signal,
    );
    await started;
    controller.abort(reason);

    await assert.rejects(waiting, reason);
    assert.equal(lookupSignal?.reason, reason);
  });

  for (const stalled of ["probe", "endpointState", "delay"] as const) {
    it(`ends at the hard deadline when ${stalled} ignores its signal`, async () => {
      const deadlines = controlledTimeouts();
      let entered!: () => void;
      const started = new Promise<void>((resolve) => {
        entered = resolve;
      });
      const stall = () => {
        entered();
        return hang<never>();
      };
      const dependencies: LakebaseReadinessDependencies = {
        now: () => 0,
        timeout: deadlines.timeout,
        probe: async () => {
          if (stalled === "probe") return stall();
          throw new Error("connection timeout");
        },
        endpointState: async () =>
          stalled === "endpointState" ? stall() : { currentState: "IDLE" },
        delay: async () => (stalled === "delay" ? stall() : undefined),
      };

      const waiting = waitUntilLakebaseConnectable({ host: "db.example" }, dependencies, {
        budgetMs: 100,
        probeTimeoutMs: 50,
      });
      await started;
      deadlines.expire(100);

      await assert.rejects(waiting, (error: unknown) => {
        assert.ok(error instanceof LakebaseReadinessError);
        assert.equal(error.attempts, 1);
        assert.match(error.message, /within 100ms/);
        assert.doesNotMatch(error.message, /TCP and TLS succeeded/);
        return true;
      });
    });
  }

  describe("native probe", () => {
    const { probe } = defaultLakebaseReadinessDependencies(
      { host: "db.example", database: "app", port: 5432, sslMode: "require" },
      undefined,
    );
    afterEach(() => mock.restore());

    it("leaves stalled client creation without opening a pool after cancellation", async () => {
      const workspace = Promise.withResolvers<databricks.WorkspaceClient>();
      spyOn(databricks, "createWorkspaceClient").mockReturnValue(workspace.promise);
      const create = spyOn(appkit, "createLakebasePool").mockImplementation(() => assert.fail());
      const controller = new AbortController();
      const pending = probe(controller.signal);
      controller.abort(new Error("deadline"));
      await assert.rejects(pending, /deadline/);
      workspace.resolve(new databricks.WorkspaceClient({ host: "https://workspace.example" }));
      await workspace.promise;
      assert.equal(create.mock.calls.length, 0);
    });

    for (const late of [false, true]) {
      it(late ? "destroys a late connection" : "does not wait for pool shutdown", async () => {
        spyOn(databricks, "createWorkspaceClient").mockResolvedValue(
          new databricks.WorkspaceClient({ host: "https://workspace.example" }),
        );
        const client = { query: mock(async () => undefined), release: mock(() => undefined) };
        const connecting = Promise.withResolvers<void>();
        const checkout = Promise.withResolvers<typeof client>();
        const pool = {
          connect: () => {
            connecting.resolve();
            return checkout.promise;
          },
          end: mock(() => hang<void>()),
        };
        spyOn(appkit, "createLakebasePool").mockReturnValue(
          pool as unknown as ReturnType<typeof appkit.createLakebasePool>,
        );
        const controller = new AbortController();
        const pending = probe(controller.signal);
        await connecting.promise;
        if (late) {
          controller.abort(new Error("deadline"));
          await assert.rejects(pending, /deadline/);
        }
        checkout.resolve(client);
        await checkout.promise;
        if (!late) await pending;
        assert.deepEqual(client.query.mock.calls, late ? [] : [["SELECT 1"]]);
        assert.deepEqual(client.release.mock.calls, [[late]]);
        assert.equal(pool.end.mock.calls.length, 1);
      });
    }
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
