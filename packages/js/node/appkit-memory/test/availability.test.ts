import { describe, expect, test } from "bun:test";
import { createWorkspaceClient, type WorkspaceClient } from "@databricks/appkit";

import { DatabricksMemoryRuntime } from "../src/databricks/_runtime.ts";

describe("managed-memory availability cache", () => {
  test("separates identical actor and store names in different workspaces", async () => {
    let firstRequests = 0;
    let secondRequests = 0;
    const first = createWorkspaceClient({ host: "https://first.example.com", token: "test-token" });
    const second = createWorkspaceClient({
      host: "https://second.example.com",
      token: "test-token",
    });
    first.request = (async () => {
      firstRequests += 1;
      return Response.json({});
    }) satisfies WorkspaceClient["request"];
    second.request = (async () => {
      secondRequests += 1;
      throw Object.assign(new Error("forbidden"), { statusCode: 403 });
    }) satisfies WorkspaceClient["request"];
    const options = { memoryStore: "availability-isolation", mode: "auto" } as const;
    const firstRuntime = new DatabricksMemoryRuntime(first, options);
    const secondRuntime = new DatabricksMemoryRuntime(second, options);

    expect(await firstRuntime.available("shared-actor")).toBe(true);
    expect(await secondRuntime.available("shared-actor")).toBe(false);
    expect(await firstRuntime.available("shared-actor")).toBe(true);
    expect(firstRequests).toBe(1);
    expect(secondRequests).toBe(1);
  });
});
