import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SERVICE_START_NODE_ENV, serviceStartEnv } from "../index.ts";
import { serviceExecuteEnv } from "../src/_environment.ts";
import { defineService } from "../src/definition.ts";

describe("CLI service execution environment", () => {
  for (const nodeEnv of [undefined, "", "development", "production", "custom"]) {
    it(`captures ${JSON.stringify(nodeEnv) ?? "absent"} NODE_ENV at execution and restores it for subprocesses`, () => {
      const definition = defineService(import.meta.url, {
        command: { environment: { SAMPLE: "configured" } },
        authCommand: { arguments: ["authenticate"] },
      });
      const startEnv: NodeJS.ProcessEnv = {
        PATH: "/tools/bin",
        UV_CONSTRAINT: "/policy/constraints.txt",
        ...(nodeEnv === undefined ? {} : { NODE_ENV: nodeEnv }),
      };
      const original = { ...startEnv };
      for (const command of [definition.command, definition.authCommand]) {
        assert.ok(command);
        const serviceEnv = serviceExecuteEnv(command, startEnv);
        assert.equal(serviceEnv.NODE_ENV, "production");
        assert.equal(command.environment?.NODE_ENV, "production");
        assert.equal(Object.hasOwn(serviceEnv, SERVICE_START_NODE_ENV), nodeEnv !== undefined);
        assert.equal(serviceEnv[SERVICE_START_NODE_ENV], nodeEnv);
        assert.deepEqual(serviceStartEnv(serviceEnv), {
          ...startEnv,
          ...("SAMPLE" in (command.environment ?? {}) ? { SAMPLE: "configured" } : {}),
        });
        assert.equal(serviceEnv.NODE_ENV, "production");
      }
      assert.deepEqual(startEnv, original);
    });
  }

  it("captures fresh execute-time state rather than a saved or injected marker", () => {
    const definition = defineService(import.meta.url, {
      command: { environment: { [SERVICE_START_NODE_ENV]: "stale", NODE_ENV: "production" } },
    });
    assert.ok(definition.command);
    assert.equal(
      serviceExecuteEnv(definition.command, {
        NODE_ENV: "development",
        [SERVICE_START_NODE_ENV]: "inherited",
      })[SERVICE_START_NODE_ENV],
      "development",
    );
    const absent = serviceExecuteEnv(definition.command, {
      [SERVICE_START_NODE_ENV]: "inherited",
    });
    assert.equal(Object.hasOwn(absent, SERVICE_START_NODE_ENV), false);
    assert.equal(Object.hasOwn(serviceStartEnv(absent), "NODE_ENV"), false);
  });

  it("preserves explicit service runtime overrides and does not mutate the service environment", () => {
    const serviceEnv = serviceExecuteEnv({ environment: { NODE_ENV: "" } }, { NODE_ENV: "custom" });
    const original = { ...serviceEnv };
    assert.equal(serviceEnv.NODE_ENV, "");
    assert.deepEqual(serviceStartEnv(serviceEnv), { NODE_ENV: "custom" });
    assert.deepEqual(serviceEnv, original);
  });

  it("uses the current process environment by default without changing it", () => {
    const original = { ...process.env };
    assert.deepEqual(serviceStartEnv(), serviceStartEnv(original));
    assert.deepEqual({ ...process.env }, original);
  });
});
