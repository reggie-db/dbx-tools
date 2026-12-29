import assert from "node:assert/strict";
import {
  createTestPluginContext,
  getListeningPort,
  mockServiceContext,
} from "@databricks/appkit/testing";
import { MASTRA_ROUTES } from "@dbx-tools/shared-mastra";
import express from "express";
import { afterEach, describe, it, vi } from "vitest";

import { MastraPlugin } from "../src/plugin.ts";

/** Workspace client whose host and token identify which identity sent a request. */
function identifiedClient(token: string) {
  return {
    getHost: async () => new URL("https://workspace.example.com"),
    authenticate: async (headers: Headers) => headers.set("authorization", `Bearer ${token}`),
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("MLflow feedback route", () => {
  it("writes with the app identity and records the forwarded human", async () => {
    vi.stubEnv("MLFLOW_EXPERIMENT_ID", "123");
    vi.stubEnv("MLFLOW_UC_TRACE_PREFIX", "");
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://127.0.0.1:4318");
    vi.stubEnv("DBX_TOOLS_CONFIG_DOTENV", "false");
    vi.stubEnv("DBX_TOOLS_CONFIG_BUNDLE", "false");
    vi.stubEnv("DBX_TOOLS_CONFIG_APP", "false");
    const context = mockServiceContext({
      serviceDatabricksClient: identifiedClient("app-token"),
      userDatabricksClient: identifiedClient("user-token"),
    });
    const nativeFetch = globalThis.fetch;
    const writes: Array<{ authorization: string | null; body: unknown }> = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input instanceof Request ? input.url : input);
      if (url.startsWith("http://127.0.0.1:")) return nativeFetch(input, init);
      if (!url.endsWith("/assessments")) return Response.json({});
      writes.push({
        authorization: new Headers(init?.headers).get("authorization"),
        body: JSON.parse(String(init?.body)),
      });
      return Response.json({ assessment: { assessment_id: "feedback-1" } });
    });

    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      new MastraPlugin({
        telemetry: false,
        retry: { enabled: false },
        feedbackMode: "mlflow",
        observability: false,
      }),
    );
    await plugin.setup();
    const app = express();
    app.use(express.json());
    const router = express.Router();
    plugin.injectRoutes(router);
    app.use("/api/mastra", router);
    const server = app.listen(0, "127.0.0.1");
    try {
      const port = await getListeningPort(server);
      const response = await fetch(`http://127.0.0.1:${port}/api/mastra${MASTRA_ROUTES.feedback}`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-forwarded-access-token": "user-token",
          "x-forwarded-user": "ada",
          "x-forwarded-email": "ada@example.com",
        },
        body: JSON.stringify({ mode: "mlflow", traceId: "tr-123", value: true }),
      });
      assert.equal(response.status, 200);
      assert.deepEqual(await response.json(), { ok: true, assessmentId: "feedback-1" });
      assert.deepEqual(writes, [
        {
          authorization: "Bearer app-token",
          body: {
            assessment: {
              trace_id: "tr-123",
              assessment_name: "user_feedback",
              source: { source_type: "HUMAN", source_id: "ada@example.com" },
              feedback: { value: true },
            },
          },
        },
      ]);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
      context.restore();
    }
  });
});
