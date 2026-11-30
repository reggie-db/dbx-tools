import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { server } from "@databricks/appkit";
import { createTestPlugin, getListeningPort } from "@databricks/appkit/testing";
import { MODEL_GATEWAY_DEFAULTS } from "@dbx-tools/shared-model-gateway";
import type express from "express";

import { gatewayBearerMiddleware, modelGatewayServerOptions } from "../src/model-gateway/server.ts";

describe("model gateway server", () => {
  it("accepts long Codex histories with a bounded JSON body limit", () => {
    assert.deepEqual(modelGatewayServerOptions(), {
      bodyLimit: MODEL_GATEWAY_DEFAULTS.bodyLimit,
      host: "0.0.0.0",
      port: 4000,
    });
    assert.equal(MODEL_GATEWAY_DEFAULTS.bodyLimit, "100mb");
  });

  it("parses requests beyond the previous 16 MB gateway boundary", async () => {
    const plugin = createTestPlugin(server, modelGatewayServerOptions({ listen: 0 }));
    plugin.extend((application) => {
      application.post("/large-json", (request, response) => {
        const body = request.body as { input?: unknown };
        response.json({ length: typeof body.input === "string" ? body.input.length : -1 });
      });
    });
    await plugin.start();
    const httpServer = plugin.getServer();
    try {
      const port = await getListeningPort(httpServer);
      const input = "x".repeat(16 * 1024 * 1024 + 1);
      const response = await fetch(`http://localhost:${port}/large-json`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ input }),
      });

      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { length: input.length });
    } finally {
      await new Promise<void>((resolve, reject) => {
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("allows embedded callers to override the body limit", () => {
    assert.deepEqual(modelGatewayServerOptions({ bodyLimit: "4mb", listen: "localhost:4400" }), {
      bodyLimit: "4mb",
      host: "localhost",
      port: 4400,
    });
  });

  it("rejects missing and invalid bearer tokens before protected routes", async () => {
    const plugin = createTestPlugin(server, modelGatewayServerOptions({ listen: 0 }));
    plugin.extend((application) => {
      application.use(
        gatewayBearerMiddleware({ allowLoopback: false, bearerToken: "expected-token" }),
      );
      application.get("/protected", (_request, response) => response.json({ ok: true }));
    });
    await plugin.start();
    const httpServer = plugin.getServer();
    try {
      const port = await getListeningPort(httpServer);
      for (const authorization of [undefined, "Bearer wrong-token"]) {
        const response = await fetch(`http://localhost:${port}/protected`, {
          headers: authorization ? { authorization } : {},
        });
        assert.equal(response.status, 401);
        assert.equal(response.headers.get("www-authenticate"), "Bearer");
        assert.deepEqual(await response.json(), {
          error: {
            message: "Invalid or missing model-gateway bearer token.",
            type: "authentication_error",
            code: "invalid_bearer_token",
          },
        });
      }

      const accepted = await fetch(`http://localhost:${port}/protected`, {
        headers: { authorization: "Bearer expected-token" },
      });
      assert.equal(accepted.status, 200);
      assert.deepEqual(await accepted.json(), { ok: true });
    } finally {
      await new Promise<void>((resolve, reject) => {
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("allows direct loopback access without a configured token by default", async () => {
    const plugin = createTestPlugin(server, modelGatewayServerOptions({ listen: 0 }));
    plugin.extend((application) => {
      application.use(gatewayBearerMiddleware({ allowLoopback: true }));
      application.get("/protected", (_request, response) => response.json({ ok: true }));
    });
    await plugin.start();
    const httpServer = plugin.getServer();
    try {
      const port = await getListeningPort(httpServer);
      const response = await fetch(`http://127.0.0.1:${port}/protected`);
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true });
    } finally {
      await new Promise<void>((resolve, reject) => {
        if (!httpServer.listening) {
          resolve();
          return;
        }
        httpServer.close((error) => (error ? reject(error) : resolve()));
      });
    }
  });

  it("requires a token when loopback access is disabled", () => {
    assert.throws(
      () => modelGatewayServerOptions({ allowLoopback: false }),
      /bearer token is required/i,
    );
  });

  it("requires the configured token from a non-loopback socket peer", () => {
    const middleware = gatewayBearerMiddleware({
      allowLoopback: true,
      bearerToken: "expected-token",
    });
    let status: number | undefined;
    let nextCalled = false;
    const response = {
      status(value: number) {
        status = value;
        return this;
      },
      setHeader() {
        return this;
      },
      json() {
        return this;
      },
    };
    const request = (authorization?: string): express.Request =>
      ({
        socket: { remoteAddress: "192.0.2.10" },
        header(name: string) {
          return name === "authorization" ? authorization : undefined;
        },
      }) as unknown as express.Request;

    middleware(request(), response as unknown as express.Response, () => {
      nextCalled = true;
    });
    assert.equal(status, 401);
    assert.equal(nextCalled, false);

    middleware(request("Bearer expected-token"), response as unknown as express.Response, () => {
      nextCalled = true;
    });
    assert.equal(nextCalled, true);
  });
});
