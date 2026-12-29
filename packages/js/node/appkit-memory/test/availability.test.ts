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

  test("propagates a probe failure and probes again on the next call", async () => {
    const client = createWorkspaceClient({
      host: "https://retry.example.com",
      token: "test-token",
    });
    let requests = 0;
    client.request = (async () => {
      requests += 1;
      if (requests === 1) {
        throw Object.assign(new Error("service unavailable"), { statusCode: 503 });
      }
      return Response.json({});
    }) satisfies WorkspaceClient["request"];
    const runtime = new DatabricksMemoryRuntime(client, { memoryStore: "retry", mode: "auto" });

    await expect(runtime.available("actor")).rejects.toMatchObject({ statusCode: 503 });
    expect(await runtime.available("actor")).toBe(true);
  });

  test("does not let one cancelled caller fail another sharing its probe", async () => {
    const client = createWorkspaceClient({
      host: "https://shared.example.com",
      token: "test-token",
    });
    const response = Promise.withResolvers<void>();
    client.request = (async ({ signal }) => {
      await response.promise;
      signal?.throwIfAborted();
      return Response.json({});
    }) satisfies WorkspaceClient["request"];
    const runtime = new DatabricksMemoryRuntime(client, { memoryStore: "shared", mode: "auto" });
    const cancel = new AbortController();

    const cancelled = runtime.available("actor", cancel.signal);
    const waiting = runtime.available("actor");
    cancel.abort();
    await expect(cancelled).rejects.toMatchObject({ name: "AbortError" });
    response.resolve();
    expect(await waiting).toBe(true);
  });
});
