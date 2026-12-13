import assert from "node:assert/strict";
import type { WorkspaceClient } from "@databricks/appkit";
import {
  createTestPluginContext,
  getListeningPort,
  runWithRequestContext,
} from "@databricks/appkit/testing";
import {
  MASTRA_ROUTES,
  MastraApprovalSummaryResponseSchema,
  type MastraApprovalSummaryRequest,
} from "@dbx-tools/shared-mastra";
import express from "express";
import { describe, it } from "vitest";

import { MastraPlugin } from "../src/plugin.ts";

describe("approval summary route", () => {
  it("validates input and returns a short model-backed explanation", async () => {
    const fixture = createTestPluginContext();
    const plugin = await fixture.attach(
      new MastraPlugin({ telemetry: false, retry: { enabled: false } }),
    );
    const requests: MastraApprovalSummaryRequest[] = [];
    Object.assign(plugin, {
      approvalSummary: async (toolName: string, input: unknown) => {
        requests.push({ toolName, input });
        return "Publish the quarterly deck to the team.";
      },
    });
    const app = express();
    app.use(express.json());
    const router = express.Router();
    plugin.injectRoutes(router);
    app.use("/api/mastra", router);
    const server = app.listen(0, "127.0.0.1");
    const port = await getListeningPort(server);
    const url = `http://127.0.0.1:${port}/api/mastra${MASTRA_ROUTES.approvalSummary}`;
    try {
      const invalid = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ toolName: "", input: {} }),
      });
      assert.equal(invalid.status, 400);
      assert.equal(requests.length, 0);

      const valid = await runWithRequestContext(
        () =>
          fetch(url, {
            method: "POST",
            headers: {
              "content-type": "application/json",
              "x-forwarded-access-token": "user-token",
              "x-forwarded-user": "approver",
            },
            body: JSON.stringify({ toolName: "deck_publish", input: { deck: "quarterly" } }),
          }),
        { userDatabricksClient: {} as WorkspaceClient },
      );
      assert.equal(valid.status, 200);
      assert.deepEqual(MastraApprovalSummaryResponseSchema.parse(await valid.json()), {
        summary: "Publish the quarterly deck to the team.",
      });
      assert.deepEqual(requests, [{ toolName: "deck_publish", input: { deck: "quarterly" } }]);
    } finally {
      await new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve())),
      );
    }
  });
});
