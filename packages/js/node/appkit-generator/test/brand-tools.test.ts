import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { STREAMING_TOOL_META_KEY } from "@dbx-tools/appkit";
import {
  BrandGenerationRunSchema,
  BrandSummarySchema,
  type BrandHistoryEntry,
} from "@dbx-tools/shared-generator";
import { ToolProgressEventSchema } from "@dbx-tools/shared-mastra";
import { Mastra } from "@mastra/core/mastra";
import { InMemoryStore } from "@mastra/core/storage";
import type { Tool } from "@mastra/core/tools";
import { brand } from "./fixtures.ts";
import { brandGenerator } from "../src/brand-generator.ts";
import { updateBrandHistory } from "../src/brand-history.ts";
import { GeneratorPlugin } from "../src/plugin.ts";
import { createBrandGenerationWorkflow, BRAND_WORKFLOW_KEY } from "../src/workflow.ts";
import type { BrandWorkflowOperations } from "../src/workflow.ts";

function fixture(operations: BrandWorkflowOperations) {
  const histories = new Map<string, BrandHistoryEntry[]>();
  const workflow = createBrandGenerationWorkflow(
    operations,
    async (identity, request, generated, events) => {
      histories.set(
        identity,
        updateBrandHistory(
          histories.get(identity) ?? [],
          request,
          generated,
          20,
          undefined,
          events,
        ),
      );
    },
  );
  const mastra = new Mastra({
    storage: new InMemoryStore(),
    workflows: { [BRAND_WORKFLOW_KEY]: workflow },
    logger: false,
  });
  const plugin = new GeneratorPlugin({});
  Object.assign(plugin, {
    operations,
    brandWorkflow: workflow,
    requireMastra: () => mastra,
    readBrandHistory: async (identity: string) => histories.get(identity) ?? [],
    writeBrandHistory: async (
      identity: string,
      update: Parameters<GeneratorPlugin["writeBrandHistory"]>[1],
    ) => {
      const next = update(histories.get(identity) ?? []);
      histories.set(identity, next);
      return next;
    },
  });
  return { plugin, mastra, histories };
}

const operations: BrandWorkflowOperations = {
  researchBrand: async () => ({
    answer: "Brand evidence",
    model: "test-model",
    sources: [],
    officialPageUrl: "https://dbx.tools/",
    visualReferences: [],
  }),
  synthesizeBrand: async () => brand,
};

describe("generator brand tools", () => {
  it("gives the brand agent its brand tools and nothing that provisions data", async () => {
    const { plugin, mastra } = fixture(operations);
    try {
      const agent = brandGenerator();
      assert.equal(typeof agent.tools, "function");
      let selected: string[] = [];
      await (agent.tools as unknown as (plugins: unknown) => Promise<unknown>)({
        generator: {
          toolkit: async (options: { only: string[] }) => {
            selected = options.only;
            return {};
          },
        },
      });
      const published = plugin.getAgentTools().map((tool) => tool.name);
      assert.deepEqual(
        selected.filter((name) => !published.includes(name)),
        [],
      );
      assert.ok(selected.includes("generate_brand"));
      assert.equal(
        selected.some((name) =>
          /schema$|materialize|dashboard|genie/.test(name.replace("get_brand_schema", "")),
        ),
        false,
      );
    } finally {
      await mastra.shutdown();
    }
  });

  it("publishes every saved-brand operation through the native AppKit registry", async () => {
    const { plugin, mastra } = fixture(operations);
    try {
      const definitions = plugin.getAgentTools();
      const names = definitions.map((tool) => tool.name);
      for (const name of [
        "generate_brand",
        "create_brand",
        "start_brand_generation",
        "list_brands",
        "get_brand",
        "get_default_brand",
        "get_brand_schema",
        "update_brand",
        "repair_brand_icon",
        "delete_brand",
        "get_brand_generation",
        "list_brand_generations",
        "cancel_brand_generation",
      ]) {
        assert.ok(names.includes(name), name);
      }
      for (const name of ["generate_brand", "create_brand", "repair_brand_icon"]) {
        const definition = definitions.find((tool) => tool.name === name) as Pick<
          Tool,
          "mcp" | "toModelOutput"
        >;
        assert.equal(definition.mcp?._meta?.[STREAMING_TOOL_META_KEY], true);
        assert.equal(typeof definition.toModelOutput, "function");
      }
      const background = definitions.find((tool) => tool.name === "start_brand_generation");
      assert.ok(background && !("mcp" in background));
      await assert.rejects(plugin.executeAgentTool("list_brands", {}), /authorized caller/);
    } finally {
      await mastra.shutdown();
    }
  });

  it("keeps embedded artwork and fonts out of model-facing brand results", async () => {
    const { plugin, mastra } = fixture(operations);
    try {
      const data = "A".repeat(40_000);
      const output = {
        brand: {
          ...brand.brand,
          assets: {
            ...brand.brand.assets,
            icon: { light: `data:image/png;base64,${data}` },
          },
          typography: {
            ...brand.brand.typography,
            webFont: {
              family: "Verified Sans",
              format: "woff2",
              url: `data:font/woff2;base64,${data}`,
            },
          },
        },
        sources: [{ url: "https://example.com/brand", fetched: true }],
        visualReferences: [],
      };
      for (const name of ["generate_brand", "create_brand", "get_brand", "get_default_brand"]) {
        const definition = plugin.getAgentTools().find((tool) => tool.name === name);
        assert.equal(typeof definition?.toModelOutput, "function");
        const modelOutput = definition!.toModelOutput!(output) as {
          value: Array<{ type: string; text: string }>;
        };
        const text = modelOutput.value[0]!.text;
        assert.doesNotMatch(text, /A{100}/);
        assert.match(text, /"mediaType":"image\/png"/);
        assert.match(text, /"mediaType":"font\/woff2"/);
        assert.match(text, /"characters":40022/);
        assert.match(text, /https:\/\/example\.com\/brand/);
        assert.match(text, /Verified Sans/);
      }
    } finally {
      await mastra.shutdown();
    }
  });

  it("reuses a saved brand without starting research or another generation", async () => {
    let researchCalls = 0;
    const { plugin, mastra, histories } = fixture({
      ...operations,
      researchBrand: async (...args) => {
        researchCalls++;
        return operations.researchBrand(...args);
      },
    });
    histories.set("alice", updateBrandHistory([], { name: "dbx tools" }, brand, 20));
    const context = { applicationUserId: "alice" };
    try {
      const summaries = await plugin.executeAgentTool("list_brands", {}, undefined, context);
      assert.ok(Array.isArray(summaries));
      assert.equal(summaries.length, 1);
      const selected = BrandSummarySchema.parse(summaries[0]);
      const saved = await plugin.executeAgentTool(
        "get_brand",
        { id: selected.id },
        undefined,
        context,
      );
      assert.deepEqual(saved, histories.get("alice")![0]);
      assert.equal(researchCalls, 0);
      assert.equal("package" in summaries[0], false);
    } finally {
      await mastra.shutdown();
    }
  });

  it("exposes caller-scoped fileRef tokens for saved brand images and fonts only", async () => {
    const { plugin, mastra, histories } = fixture(operations);
    const logoDataUrl = "data:image/png;base64,iVBORw0KGgo=";
    const visualDataUrl = "data:image/jpeg;base64,/9j/4AAQSkZJRg==";
    const fontDataUrl = "data:font/woff2;base64,d09GMgAB";
    const brandWithArtwork = {
      ...brand,
      brand: {
        ...brand.brand,
        assets: {
          ...brand.brand.assets,
          logo: { light: logoDataUrl },
        },
        typography: {
          ...brand.brand.typography,
          webFont: {
            family: "Verified Sans",
            format: "woff2" as const,
            url: fontDataUrl,
          },
        },
      },
      visualReferences: [
        {
          platform: "ios" as const,
          appName: "Demo App",
          pageUrl: "https://apps.apple.com/us/app/demo/id1",
          images: [
            {
              url: "https://example.com/screen.jpg",
              contentType: "image/jpeg",
              dataUrl: visualDataUrl,
            },
          ],
        },
      ],
    };
    histories.set("alice", updateBrandHistory([], { name: "Sheetz" }, brandWithArtwork, 20));
    const entry = histories.get("alice")![0]!;
    try {
      const definition = plugin.getAgentTools().find((tool) => tool.name === "get_brand");
      const modelOutput = definition!.toModelOutput!(entry) as {
        value: Array<{ type: string; text: string }>;
      };
      const parsed = JSON.parse(modelOutput.value[0]!.text) as {
        package: {
          brand: {
            assets: { logo: { light: { fileRef?: string } } };
            typography: { webFont: { url: { fileRef?: string } } };
          };
          visualReferences: Array<{ images: Array<{ dataUrl: { fileRef?: string } }> }>;
        };
      };
      const logoRef = parsed.package.brand.assets.logo.light.fileRef;
      const visualRef = parsed.package.visualReferences[0]!.images[0]!.dataUrl.fileRef;
      assert.equal(logoRef, `file-ref:brand/${entry.id}/package/brand/assets/logo/light`);
      assert.equal(
        visualRef,
        `file-ref:brand/${entry.id}/package/visualReferences/0/images/0/dataUrl`,
      );
      const fontRef = parsed.package.brand.typography.webFont.url.fileRef;
      assert.equal(fontRef, `file-ref:brand/${entry.id}/package/brand/typography/webFont/url`);
      assert.equal(await plugin.resolveFileReference(fontRef!, "alice"), fontDataUrl);
      assert.equal(await plugin.resolveFileReference(fontRef!, "bob"), undefined);
      // Tool outputs without a saved id get no reference.
      const unsavedOutput = plugin.getAgentTools().find((tool) => tool.name === "generate_brand")!
        .toModelOutput!(brandWithArtwork) as { value: Array<{ type: string; text: string }> };
      assert.doesNotMatch(unsavedOutput.value[0]!.text, /"fileRef"/);

      assert.equal(await plugin.resolveFileReference(logoRef!, "alice"), logoDataUrl);
      assert.equal(await plugin.resolveFileReference(visualRef!, "alice"), visualDataUrl);
      // Another caller cannot resolve Alice's saved brand artwork.
      assert.equal(await plugin.resolveFileReference(logoRef!, "bob"), undefined);
      assert.equal(await plugin.resolveFileReference("file-ref:other/foo", "alice"), undefined);
      // Other fields, prototype properties and missing paths never resolve.
      for (const path of [
        "/package/brand/typography/webFont/family",
        "/package/brand/links/website",
        "/package/brand/name",
        "/package/brand/assets",
        "/package/visualReferences/length",
        "/__proto__/toString",
        "/package/brand/assets/constructor/name",
        "/package/missing/logo",
        "/",
        "",
      ]) {
        const rejected = `file-ref:brand/${entry.id}${path}`;
        assert.equal(await plugin.resolveFileReference(rejected, "alice"), undefined, rejected);
      }
    } finally {
      await mastra.shutdown();
    }
  });

  it("streams structured events before completion and saves under the caller identity", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let receive: () => void = () => undefined;
    const received = new Promise<void>((resolve) => {
      receive = resolve;
    });
    const progress: unknown[] = [];
    const { plugin, mastra, histories } = fixture({
      ...operations,
      researchBrand: async (request, signal, report) => {
        await report?.({
          type: "progress",
          stage: "search",
          status: "running",
          message: "Reading brand evidence",
          current: 1,
          total: 2,
        });
        await gate;
        return operations.researchBrand(request, signal, report);
      },
    });
    try {
      let completed = false;
      const result = plugin
        .executeAgentTool("generate_brand", { name: "dbx tools" }, undefined, {
          resourceId: "alice",
          writeProgress: async (event) => {
            const validated = ToolProgressEventSchema.parse(event);
            progress.push(validated);
            // Any status opens the gate, so a wrong event fails an assertion instead of hanging.
            if (validated.type === "tool_status") receive();
          },
        })
        .then((value) => {
          completed = true;
          return value;
        });
      await received;
      assert.equal(completed, false);
      assert.ok(
        progress.some(
          (event) =>
            typeof event === "object" &&
            event !== null &&
            "data" in event &&
            JSON.stringify(event.data).includes('"current":1'),
        ),
      );
      const call = ToolProgressEventSchema.parse(progress[0]);
      assert.ok(call.type === "tool_call");
      assert.deepEqual([call.toolName, call.status], ["search", "running"]);
      release();
      assert.deepEqual(await result, brand);
      assert.equal(histories.get("alice")?.length, 1);
      assert.equal(histories.has("bob"), false);
      const [entry] = histories.get("alice")!;
      assert.deepEqual(
        await plugin.executeAgentTool("get_brand", { id: entry!.id }, undefined, {
          resourceId: "alice",
        }),
        entry,
      );
      await assert.rejects(
        plugin.executeAgentTool("get_brand", { id: entry!.id }, undefined, { resourceId: "bob" }),
        /not found/,
      );
      const summaries = await plugin.executeAgentTool("list_brands", {}, undefined, {
        resourceId: "alice",
      });
      assert.equal(Array.isArray(summaries), true);
      assert.equal("package" in (summaries as object[])[0]!, false);
    } finally {
      release();
      await mastra.shutdown();
    }
  });

  it("uses the trusted application identity rather than a durable resource id", async () => {
    const { plugin, mastra, histories } = fixture(operations);
    histories.set("alice", updateBrandHistory([], { name: "dbx tools" }, brand, 20));
    try {
      const context = {
        applicationUserId: "alice",
        resourceId: "alice@service-principal",
      };
      const entry = histories.get("alice")![0]!;
      const summaries = await plugin.executeAgentTool("list_brands", {}, undefined, context);
      assert.equal((summaries as Array<{ id: string }>)[0]?.id, entry.id);
      assert.deepEqual(
        await plugin.executeAgentTool("get_brand", { id: entry.id }, undefined, context),
        entry,
      );
      assert.equal(histories.has(context.resourceId), false);
    } finally {
      await mastra.shutdown();
    }
  });

  it("edits one saved brand while retaining provenance", async () => {
    const { plugin, mastra, histories } = fixture(operations);
    histories.set("alice", updateBrandHistory([], { name: "dbx tools" }, brand, 20));
    try {
      const entry = histories.get("alice")![0]!;
      await plugin.executeAgentTool(
        "update_brand",
        {
          id: entry.id,
          brand: {
            ...entry.package.brand,
            name: "Revised",
            voice: { ...entry.package.brand.voice, lexicon: ["dbx.tools"] },
          },
        },
        undefined,
        { resourceId: "alice" },
      );
      const updated = histories.get("alice")![0]!;
      assert.equal(updated.package.brand.name, "Revised");
      assert.deepEqual(updated.package.sources, entry.package.sources);
      assert.deepEqual(updated.package.brand.voice.lexicon, ["dbx.tools"]);
      await assert.rejects(
        plugin.executeAgentTool(
          "update_brand",
          { id: entry.id, brand: entry.package.brand },
          undefined,
          { resourceId: "bob" },
        ),
        /not found/,
      );
    } finally {
      await mastra.shutdown();
    }
  });

  it("creates a brand when the model guesses an id that names no saved one", async () => {
    const { plugin, mastra, histories } = fixture(operations);
    try {
      await plugin.executeAgentTool(
        "generate_brand",
        { historyId: "nvidia", name: "NVIDIA" },
        undefined,
        { resourceId: "alice" },
      );
      const [entry] = histories.get("alice")!;
      assert.equal(entry!.request.name, "NVIDIA");
      assert.equal(entry!.request.historyId, undefined);
      await plugin.executeAgentTool(
        "generate_brand",
        { historyId: entry!.id, name: "NVIDIA" },
        undefined,
        { resourceId: "alice" },
      );
      assert.equal(histories.get("alice")!.length, 1);
    } finally {
      await mastra.shutdown();
    }
  });

  it("creates a brand once and never replaces the saved one", async () => {
    let researched = 0;
    const { plugin, mastra, histories } = fixture({
      ...operations,
      researchBrand: (...args) => {
        researched += 1;
        return operations.researchBrand(...args);
      },
    });
    const create = (args: object, resourceId = "alice") =>
      plugin.executeAgentTool("create_brand", args, undefined, { resourceId });
    try {
      await create({ name: "Tesla" });
      const [entry] = histories.get("alice")!;
      assert.equal(entry!.request.name, "Tesla");
      // Asking again for a better logo is how a run replaced the brand it had just saved.
      for (const name of [" tesla ", entry!.package.brand.name]) {
        assert.deepEqual(await create({ name, prompt: "Find the white logo." }), entry);
      }
      assert.deepEqual(histories.get("alice"), [entry]);
      assert.equal(researched, 1);
      // AppKit reports invalid input to the model instead of throwing.
      await create({ name: "Other", historyId: entry!.id });
      assert.deepEqual(histories.get("alice"), [entry]);
      await create({ name: "Tesla" }, "bob");
      assert.equal(researched, 2);
    } finally {
      await mastra.shutdown();
    }
  });

  it("scopes background status, cancellation, and deletion to the caller", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const { plugin, mastra, histories } = fixture({
      ...operations,
      researchBrand: async (request, signal, report) => {
        await gate;
        return operations.researchBrand(request, signal, report);
      },
    });
    try {
      const started = await plugin.executeAgentTool(
        "start_brand_generation",
        { name: "dbx tools" },
        undefined,
        { resourceId: "alice" },
      );
      const run = BrandGenerationRunSchema.parse(started);
      assert.deepEqual(
        await plugin.executeAgentTool("get_brand_generation", { id: run.id }, undefined, {
          resourceId: "bob",
        }),
        { run: null },
      );
      await assert.rejects(
        plugin.executeAgentTool("cancel_brand_generation", { id: run.id }, undefined, {
          resourceId: "bob",
        }),
        /not found/,
      );
      const cancelled = await plugin.executeAgentTool(
        "cancel_brand_generation",
        { id: run.id },
        undefined,
        { resourceId: "alice" },
      );
      assert.equal(BrandGenerationRunSchema.parse(cancelled).status, "cancelled");
      histories.set("alice", updateBrandHistory([], { name: "dbx tools" }, brand, 20));
      histories.set("bob", updateBrandHistory([], { name: "dbx tools" }, brand, 20));
      const id = histories.get("alice")![0]!.id;
      await plugin.executeAgentTool("delete_brand", { id }, undefined, { resourceId: "alice" });
      assert.equal(histories.get("alice")?.length, 0);
      assert.equal(histories.get("bob")?.length, 1);
    } finally {
      release();
      await mastra.shutdown();
    }
  });
});
