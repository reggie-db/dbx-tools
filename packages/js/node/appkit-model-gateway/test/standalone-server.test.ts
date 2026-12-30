import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type express from "express";

import { ModelGateway } from "../src/gateway.ts";
import { modelGatewayHttpRoutes } from "../src/routes.ts";
import {
  gatewayBearerMiddleware,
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

  it("returns 401 for unauthenticated event, session, and decision requests", async () => {
    const gateway = new ModelGateway({ events: true });
    try {
      const registered = standaloneRoutes(gateway);
      const guard = registered.indexOf("use");
      for (const path of [
        "/v1/events",
        "/v1/ai-decide/sessions/:sessionId",
        "/v1/ai-decide/decisions/:decisionId",
      ]) {
        assert.ok(registered.indexOf(`get ${path}`) > guard, `${path} is behind the bearer check`);
      }
    } finally {
      await gateway.close();
    }
    const middleware = gatewayBearerMiddleware({ allowLoopback: false, bearerToken: "secret" });
    for (const authorization of [undefined, "Bearer wrong"]) {
      let status = 0;
      let passed = false;
      const response = {
        status(code: number) {
          status = code;
          return response;
        },
        setHeader: () => response,
        json: () => response,
      };
      middleware(
        {
          socket: { remoteAddress: "10.0.0.5" },
          header: (name: string) => (name === "authorization" ? authorization : undefined),
        } as unknown as express.Request,
        response as unknown as express.Response,
        () => {
          passed = true;
        },
      );
      assert.equal(passed, false);
      assert.equal(status, 401);
    }
  });
});
