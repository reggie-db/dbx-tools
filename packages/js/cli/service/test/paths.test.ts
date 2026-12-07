import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { resolveServicePaths, type ServiceRuntimeContext } from "../src/_paths.ts";
import type { CliServiceDefinition } from "../src/definition.ts";

const DEFINITION: CliServiceDefinition = {
  id: "com.example.gateway",
  name: "Example Gateway",
  packageName: "@example/gateway",
  icon: "/example/icon.png",
};

describe("CLI service current-user paths", () => {
  for (const platform of ["linux", "darwin", "win32"] as const) {
    it(`isolates control endpoints by user and service on ${platform}`, () => {
      const runtime: ServiceRuntimeContext = {
        platform,
        environment: {},
        homeDirectory: "/home/first",
        temporaryDirectory: "/tmp/shared",
        userId: 1000,
      };
      const first = resolveServicePaths(DEFINITION, runtime);
      const second = resolveServicePaths(DEFINITION, {
        ...runtime,
        homeDirectory: "/home/second",
        userId: 1001,
      });
      assert.notEqual(first.controlAddress, second.controlAddress);
      assert.notEqual(
        first.controlAddress,
        resolveServicePaths(DEFINITION, { ...runtime, userId: 1001 }).controlAddress,
      );
      assert.notEqual(
        first.controlAddress,
        resolveServicePaths({ ...DEFINITION, id: "com.example.other" }, runtime).controlAddress,
      );
      assert.equal(first.controlAddress, resolveServicePaths(DEFINITION, runtime).controlAddress);
      assert.equal(
        first.controlAddress,
        resolveServicePaths(DEFINITION, { ...runtime, homeDirectory: "/custom/home" })
          .controlAddress,
      );
    });
  }

  it("uses the home directory for user isolation when a numeric user ID is unavailable", () => {
    const runtime: ServiceRuntimeContext = {
      platform: "win32",
      environment: {},
      homeDirectory: "C:\\Users\\first",
      temporaryDirectory: "C:\\Temp",
    };
    assert.notEqual(
      resolveServicePaths(DEFINITION, runtime).controlAddress,
      resolveServicePaths(DEFINITION, {
        ...runtime,
        homeDirectory: "C:\\Users\\second",
      }).controlAddress,
    );
  });
});
