import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type express from "express";

import { ModelGateway } from "../src/gateway.ts";
import { modelGatewayHttpRoutes } from "../src/routes.ts";
import {
  gatewayCaller,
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
        const table = modelGatewayHttpRoutes(gateway, () => "anonymous");
        assert.equal(
          table.some(({ name }) => name === "events"),
          events,
        );
        // Anonymous routes answer before the access policy; it guards the rest.
        assert.deepEqual(standaloneRoutes(gateway), [
          "get /v1/ai-decide/decisions/:decisionId",
          "use",
          "get /api/healthz",
          ...table
            .filter(({ name, anonymous }) => name !== "health" && !anonymous)
            .map(({ method, path }) => `${method} ${path}`),
        ]);
      } finally {
        await gateway.close();
      }
    }
  });

  it("authenticates AI Decide record callers by bearer token, not by loopback", () => {
    const request = (authorization?: string) =>
      ({
        header: (name: string) => (name === "authorization" ? authorization : undefined),
        socket: { remoteAddress: "127.0.0.1" },
      }) as unknown as express.Request;
    const withToken = gatewayCaller({ allowLoopback: true, bearerToken: "secret" });
    assert.equal(withToken(request()), "anonymous");
    assert.equal(withToken(request("Bearer secret")), "authenticated");
    assert.equal(withToken(request("Bearer wrong")), "rejected");
    assert.equal(withToken(request("Basic c2VjcmV0")), "rejected");
    const loopbackOnly = gatewayCaller({ allowLoopback: true });
    assert.equal(loopbackOnly(request()), "anonymous");
    assert.equal(loopbackOnly(request("Bearer anything")), "rejected");
  });
});
