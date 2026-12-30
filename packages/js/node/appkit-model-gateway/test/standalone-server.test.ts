import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type express from "express";

import { ModelGateway } from "../src/gateway.ts";
import { modelGatewayHttpRoutes } from "../src/routes.ts";
import {
  registerModelGatewayRoutes,
  startModelGateway,
} from "../src/standalone/standalone-server.ts";

function standaloneRoutes(gateway: ModelGateway): string[] {
  const registered: string[] = [];
  const record = (method: string) => (path: unknown) => {
    registered.push(typeof path === "string" ? `${method} ${path}` : method);
  };
  registerModelGatewayRoutes(
    {
      use: record("use"),
      get: record("get"),
      post: record("post"),
    } as unknown as express.Application,
    gateway,
    { allowLoopback: true },
  );
  return registered;
}

describe("standalone model gateway", () => {
  it("refuses to start without a token unless loopback access is allowed", async () => {
    await assert.rejects(() => startModelGateway(), /bearer token is required/i);
  });

  it("guards and serves the plugin route table from the origin", async () => {
    for (const events of [false, true]) {
      const gateway = new ModelGateway({ events });
      try {
        const table = modelGatewayHttpRoutes(gateway);
        assert.equal(
          table.some(({ name }) => name === "events"),
          events,
        );
        assert.deepEqual(standaloneRoutes(gateway), [
          "use",
          "get /api/healthz",
          ...table
            .filter(({ name }) => name !== "health")
            .map(({ method, path }) => `${method} ${path}`),
        ]);
      } finally {
        await gateway.close();
      }
    }
  });
});
