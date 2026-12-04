import assert from "node:assert/strict";
import {
  getCallerContext,
  Plugin,
  ResourceType,
  runInCallerContext,
  toPlugin,
  type BasePluginConfig,
  type PluginManifest,
} from "@databricks/appkit";
import { createTestApp } from "@databricks/appkit/testing";
import { describe, it } from "vitest";
import { asServicePrincipal, runAsServicePrincipal } from "../src/identity.ts";

interface ShutdownProbeConfig extends BasePluginConfig {
  calls?: string[];
}

class ShutdownProbePlugin extends Plugin<ShutdownProbeConfig> {
  static manifest = {
    name: "shutdownProbe",
    displayName: "Shutdown Probe",
    description: "Native lifecycle test fixture",
    stability: "stable",
    resources: { required: [], optional: [] },
  } satisfies PluginManifest<"shutdownProbe">;

  override async setup() {
    this.config.calls?.push("setup");
  }

  override async shutdown() {
    this.config.calls?.push("shutdown");
  }
}

const shutdownProbe = toPlugin(ShutdownProbePlugin);

class AppOnlyProbePlugin extends Plugin {
  static manifest = {
    name: "appOnlyProbe",
    displayName: "App-only Probe",
    description: "App-level caller-scope guard fixture",
    stability: "stable",
    resources: {
      required: [
        {
          type: ResourceType.POSTGRES,
          alias: "database",
          resourceKey: "database",
          description: "App-only Lakebase resource",
          permission: "CAN_CONNECT_AND_CREATE",
          fields: {
            instance_name: { env: "LAKEBASE_INSTANCE_NAME" },
            database_name: { env: "PGDATABASE" },
          },
          required: true,
        },
      ],
      optional: [],
    },
  } satisfies PluginManifest<"appOnlyProbe">;

  override exports() {
    return {
      ping: () => "service-principal",
      pool: {
        connect: async () => ({
          query: async () => ({
            rows: [{ caller: getCallerContext() === undefined ? "app" : "user" }],
          }),
        }),
      },
    };
  }
}

const appOnlyProbe = toPlugin(AppOnlyProbePlugin);

describe("AppKit native lifecycle compatibility", () => {
  it("joins idempotent close and permits sequential no-server boots", async () => {
    const firstCalls: string[] = [];
    const first = await createTestApp({
      plugins: [shutdownProbe({ calls: firstCalls })],
      server: false,
    });

    await Promise.all([first.close(), first.close()]);
    assert.deepEqual(firstCalls, ["setup", "shutdown"]);

    const secondCalls: string[] = [];
    const second = await createTestApp({
      plugins: [shutdownProbe({ calls: secondCalls })],
      server: false,
    });
    await second.close();
    assert.deepEqual(secondCalls, ["setup", "shutdown"]);
  });

  it("keeps app-only resources behind the app-level caller-scope guard", async () => {
    const app = await createTestApp({
      plugins: [appOnlyProbe()],
      server: false,
      env: {
        LAKEBASE_INSTANCE_NAME: "test-instance",
        PGDATABASE: "test-database",
      },
    });
    try {
      const request = {
        header(name: string) {
          return {
            "x-forwarded-access-token": "test-token",
            "x-forwarded-user": "test-user",
          }[name.toLowerCase()];
        },
      };
      assert.throws(
        () => app.plugins.asUser(request as never).appOnlyProbe.ping(),
        /app-only.*does not support OBO/i,
      );
    } finally {
      await app.close();
    }
  });

  it("runs app-owned resources as the service principal inside a caller scope", async () => {
    const app = await createTestApp({
      plugins: [appOnlyProbe()],
      server: false,
      env: {
        LAKEBASE_INSTANCE_NAME: "test-instance",
        PGDATABASE: "test-database",
      },
    });
    try {
      const probe = app.plugins.appOnlyProbe;
      const owned = asServicePrincipal(probe);
      const caller = {
        client: {} as never,
        principal: { type: "user", userId: "test-user" },
        workspaceId: Promise.resolve("123"),
      } as const;
      await runInCallerContext(caller, async () => {
        assert.throws(() => probe.ping(), /app-only.*does not support OBO/i);
        assert.equal(
          runAsServicePrincipal(() => probe.ping()),
          "service-principal",
        );
        assert.equal(owned.ping(), "service-principal");
        const client = await owned.pool.connect();
        const result = await client.query();
        assert.deepEqual(result.rows, [{ caller: "app" }]);
        assert.equal(getCallerContext()?.principal.userId, "test-user");
      });
    } finally {
      await app.close();
    }
  });
});
