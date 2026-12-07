import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defaultBrandContext } from "@dbx-tools/shared-core";
import {
  BrandGenerationEventSchema,
  BrandGenerationRunSchema,
  GeneratorPluginClient,
  brandGenerateUrl,
  UpdateBrandHistoryRequestSchema,
  DeleteBrandHistoryRequestSchema,
  RepairBrandIconRequestSchema,
} from "../src/brand.ts";

describe("brand generation browser contract", () => {
  it("reattaches after a failed observation request without failing the run", async () => {
    const initial = BrandGenerationRunSchema.parse({
      id: "01a241de-0dc6-77c2-9d47-fd991a138ce5",
      request: { name: "Acme" },
      status: "running",
      events: [
        {
          type: "progress",
          stage: "visuals",
          status: "warning",
          message: "App unavailable; continuing",
        },
      ],
    });
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const connection: boolean[] = [];
    let requests = 0;
    const snapshots = [];
    for await (const snapshot of client.watchBrandRun(initial, {
      onConnectionChange: (connected) => {
        connection.push(connected);
      },
      fetch: async (input) => {
        assert.equal(
          String(input),
          "/api/custom-generator/brand/run?id=01a241de-0dc6-77c2-9d47-fd991a138ce5",
        );
        if (requests++ === 0) return Response.json({ error: "Temporary failure" }, { status: 503 });
        return Response.json({
          run: {
            ...initial,
            status: "complete",
            events: [
              ...initial.events,
              {
                type: "result",
                package: { brand: defaultBrandContext, sources: [] },
              },
            ],
          },
        });
      },
    })) {
      snapshots.push(snapshot);
    }
    assert.deepEqual(connection, [false, true]);
    assert.equal(snapshots.at(-1)?.status, "complete");
    assert.equal(snapshots.at(-1)?.events[0]?.type, "progress");
  });

  it("only cancels server work through the explicit run cancellation endpoint", async () => {
    const calls: string[] = [];
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const initial = await client.startBrandRun(
      { name: "Acme" },
      {
        fetch: async (input) => {
          calls.push(String(input));
          return Response.json({
            id: "01a241de-0dc6-77c2-9d47-fd991a138ce5",
            request: { name: "Acme" },
            status: "running",
            events: [],
          });
        },
      },
    );
    const observer = client.watchBrandRun(initial);
    await observer.next();
    await observer.return(undefined);
    assert.deepEqual(calls, ["/api/custom-generator/brand/run"]);
    const cancelled = await client.cancelBrandRun(initial.id, {
      fetch: async (input, init) => {
        calls.push(String(input));
        assert.deepEqual(JSON.parse(String(init?.body)), { id: initial.id });
        return Response.json({ ...initial, status: "cancelled" });
      },
    });
    assert.equal(cancelled.status, "cancelled");
    assert.deepEqual(calls, [
      "/api/custom-generator/brand/run",
      "/api/custom-generator/brand/run/cancel",
    ]);
  });

  it("lists every active background run", async () => {
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const runs = await client.brandRuns({
      fetch: async (input) => {
        assert.equal(String(input), "/api/custom-generator/brand/runs");
        return Response.json({
          runs: [
            {
              id: "01a241de-0dc6-77c2-9d47-fd991a138ce5",
              request: { name: "Acme" },
              status: "running",
              events: [],
            },
            {
              id: "01a241de-0dc6-77c2-9d47-fd991a138ce6",
              request: { name: "Other" },
              status: "running",
              events: [],
            },
          ],
        });
      },
    });
    assert.equal(runs.length, 2);
  });
  it("derives the generation endpoint from the published base path", () => {
    assert.equal(
      brandGenerateUrl("/api/custom-generator/"),
      "/api/custom-generator/brand/generate",
    );
  });

  it("streams and validates progress followed by the generated package", async () => {
    const events = [
      {
        type: "progress",
        stage: "search",
        status: "running",
        message: "Searching official sources",
        detail: "Acme official brand guidelines",
        url: "https://dbx.tools/",
      },
      {
        type: "result",
        package: {
          brand: defaultBrandContext,
          sources: [{ url: "https://dbx.tools/", title: "dbx tools", fetched: true }],
        },
      },
    ].map((event) => BrandGenerationEventSchema.parse(event));
    const body = events
      .map((event) => `event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`)
      .join("");
    let requestUrl = "";
    let requestBody = "";
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const received = [];

    for await (const event of client.generate(
      { name: "dbx tools", website: "https://dbx.tools/" },
      {
        fetch: async (input, init) => {
          requestUrl = String(input);
          requestBody = String(init?.body);
          return new Response(body, {
            headers: { "Content-Type": "text/event-stream" },
          });
        },
      },
    )) {
      received.push(event);
    }

    assert.equal(requestUrl, "/api/custom-generator/brand/generate");
    assert.deepEqual(JSON.parse(requestBody), {
      name: "dbx tools",
      website: "https://dbx.tools/",
    });
    assert.deepEqual(received, events);
  });

  it("loads persisted generated brands from the published history route", async () => {
    let requestUrl = "";
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const brands = await client.brandHistory({
      fetch: async (input) => {
        requestUrl = String(input);
        return Response.json({
          brands: [
            {
              id: "brand-1",
              request: { prompt: "dbx tools\ndbx.tools" },
              generatedAt: "2026-10-20T12:00:00.000Z",
              package: {
                brand: defaultBrandContext,
                sources: [{ url: "https://dbx.tools/", fetched: true }],
              },
            },
          ],
        });
      },
    });

    assert.equal(requestUrl, "/api/custom-generator/brand/history");
    assert.equal(brands[0]?.package.brand.name, defaultBrandContext.name);
  });

  it("updates a named saved brand through the published history route", async () => {
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const changed = { ...defaultBrandContext, name: "Renamed brand" };
    const controller = new AbortController();
    const entry = await client.updateBrandHistory(
      { id: "brand-1", brand: changed },
      {
        signal: controller.signal,
        fetch: async (input, init) => {
          assert.equal(String(input), "/api/custom-generator/brand/history");
          assert.equal(init?.method, "PUT");
          assert.equal(init?.signal, controller.signal);
          assert.deepEqual(JSON.parse(String(init?.body)), { id: "brand-1", brand: changed });
          return Response.json({
            id: "brand-1",
            request: { name: "Original research" },
            generatedAt: "2026-10-20T12:00:00.000Z",
            package: {
              brand: changed,
              sources: [{ url: "https://dbx.tools/", fetched: true }],
            },
          });
        },
      },
    );
    assert.equal(entry.package.brand.name, "Renamed brand");
    assert.equal(entry.request.name, "Original research");
    assert.equal(entry.package.sources[0]?.url, "https://dbx.tools/");
  });

  it("deletes a saved brand through the published user-scoped history route", async () => {
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const controller = new AbortController();
    const brands = await client.deleteBrandHistory(
      { id: "brand-1" },
      {
        signal: controller.signal,
        fetch: async (input, init) => {
          assert.equal(String(input), "/api/custom-generator/brand/history");
          assert.equal(init?.method, "DELETE");
          assert.equal(init?.signal, controller.signal);
          assert.deepEqual(JSON.parse(String(init?.body)), { id: "brand-1" });
          return Response.json({ brands: [] });
        },
      },
    );
    assert.deepEqual(brands, []);
  });

  it("requests saved-icon repair or explicit image-model generation", async () => {
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    const entry = await client.repairBrandIcon(
      { id: "brand-1", mode: "generate" },
      {
        fetch: async (input, init) => {
          assert.equal(String(input), "/api/custom-generator/brand/icon/repair");
          assert.equal(init?.method, "POST");
          assert.deepEqual(JSON.parse(String(init?.body)), { id: "brand-1", mode: "generate" });
          return Response.json({
            id: "brand-1",
            request: { name: "Original" },
            generatedAt: "2026-10-20T12:00:00.000Z",
            package: { brand: defaultBrandContext, sources: [] },
          });
        },
      },
    );
    assert.equal(entry.id, "brand-1");
    assert.equal(
      RepairBrandIconRequestSchema.safeParse({ id: "brand-1", mode: "unknown" }).success,
      false,
    );
  });

  it("rejects invalid deletion requests and reports active-update conflicts", async () => {
    assert.equal(DeleteBrandHistoryRequestSchema.safeParse({ id: " " }).success, false);
    assert.equal(
      DeleteBrandHistoryRequestSchema.safeParse({ id: "brand-1", user: "other" }).success,
      false,
    );
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    await assert.rejects(
      client.deleteBrandHistory(
        { id: "brand-1" },
        {
          fetch: async () =>
            Response.json(
              { error: "Cancel this brand's update before deleting it." },
              { status: 409 },
            ),
        },
      ),
      /Cancel this brand's update/,
    );
  });

  it("rejects invalid updates and reports inaccessible saved brands", async () => {
    assert.equal(
      UpdateBrandHistoryRequestSchema.safeParse({ id: "", brand: defaultBrandContext }).success,
      false,
    );
    assert.equal(
      UpdateBrandHistoryRequestSchema.safeParse({
        id: "brand-1",
        brand: defaultBrandContext,
        sources: [],
      }).success,
      false,
    );
    const client = new GeneratorPluginClient({ basePath: "/api/custom-generator" });
    await assert.rejects(
      client.updateBrandHistory(
        { id: "another-user-brand", brand: defaultBrandContext },
        {
          fetch: async () => Response.json({ error: "Saved brand not found." }, { status: 404 }),
        },
      ),
      /Saved brand not found/,
    );
  });
});
