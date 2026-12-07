import { describe, expect, it } from "bun:test";
import type { PresentationStore } from "@dbx-tools/presentation";
import { MemoryFileSystem } from "@dbx-tools/shared-fs";
import {
  PresentationCreateSchema,
  PresentationComponentDiscoveryResultSchema,
  parsePresentationBrand,
  resolvePresentationBrand,
} from "@dbx-tools/shared-presentation";
import { createPresentationOperations, presentationToolRegistry } from "../src/operations.ts";
import { presentationWorkflowFilesystem } from "../src/plugin.ts";

describe("presentation operation catalog", () => {
  it("shares the published input schema and denies missing caller context", async () => {
    const operations = createPresentationOperations({} as PresentationStore, () => {
      throw new Error("No authenticated caller");
    });
    expect(operations.presentation_create.schema.shape.document).toBe(
      PresentationCreateSchema.shape.document,
    );
    const registry = presentationToolRegistry(operations);
    expect(Object.keys(registry).sort()).toEqual([
      "presentation_apply",
      "presentation_artifact",
      "presentation_brand_apply",
      "presentation_brand_preview",
      "presentation_components",
      "presentation_create",
      "presentation_export",
      "presentation_export_cancel",
      "presentation_export_status",
      "presentation_generate",
      "presentation_generation_cancel",
      "presentation_generation_status",
      "presentation_inspect",
      "presentation_open",
      "presentation_preview",
      "presentation_undo",
      "presentation_validate",
    ]);
    expect(Object.keys(registry).some((name) => /share|presence|publish|account/.test(name))).toBe(
      false,
    );
    expect(registry.presentation_apply?.annotations).toMatchObject({
      effect: "write",
      destructive: true,
      requiresUserContext: true,
    });
    await expect(operations.presentation_inspect.execute({ id: "sample" })).rejects.toThrow(
      "No authenticated caller",
    );
    expect(
      operations.presentation_inspect.schema.safeParse({ id: "sample", scope: "bob" }).success,
    ).toBe(false);
  });

  it("shares discovery, brand, open, artifact, cancellation, and approval behavior", async () => {
    const progress: string[] = [];
    const store = {
      inspect: async () => ({
        presentation: { id: "sample", revision: 0 },
        document: {
          deck: {
            schemaVersion: 1,
            id: "sample",
            title: "Sample",
            theme: "simple",
            sections: [],
            assets: {},
            revision: 0,
            createdAt: "2026-12-07T00:00:00.000Z",
            updatedAt: "2026-12-07T00:00:00.000Z",
          },
          slides: {},
        },
      }),
    } as unknown as PresentationStore;
    const operations = createPresentationOperations(
      store,
      () => ({
        scope: "alice",
        author: { kind: "human", name: "Alice" },
        progress: ({ stage }) => {
          progress.push(stage);
        },
      }),
      {
        previewBrand: ({ brand }, caller) => {
          void caller.progress?.({ stage: "brand-preview" });
          return resolvePresentationBrand(parsePresentationBrand(brand), {
            fonts: [
              { family: "DM Sans", exportEligible: true },
              { family: "DM Mono", exportEligible: true },
            ],
          });
        },
        applyBrand: (input) => ({
          status: "accepted",
          presentation: {
            id: input.presentation.id,
            revision: input.presentation.revision + 1,
          },
        }),
        resolveArtifact: async () => undefined,
        startGeneration: async (input) => ({
          operation: { id: input.operationId },
          state: "pending",
          attempt: 0,
        }),
        generationStatus: async (id) => ({
          operation: { id },
          state: "running",
          attempt: 1,
          workflowId: id,
        }),
        cancelGeneration: async (id) => ({
          operation: { id },
          state: "cancelled",
          attempt: 1,
          workflowId: id,
        }),
        startExport: async (input) => ({
          operation: { id: input.operationId },
          state: "pending",
          attempt: 0,
        }),
        exportStatus: async (id) => ({
          operation: { id },
          state: "running",
          attempt: 1,
          workflowId: id,
        }),
        cancelExport: async (id) => ({
          operation: { id },
          state: "cancelled",
          attempt: 1,
          workflowId: id,
        }),
      },
    );
    expect(
      PresentationComponentDiscoveryResultSchema.parse(
        await operations.presentation_components.execute({}),
      ).components.length,
    ).toBeGreaterThan(1);
    expect(
      await operations.presentation_open.execute({ id: "sample", mode: "present" }),
    ).toMatchObject({ mode: "present", revision: { presentation: { id: "sample" } } });
    await operations.presentation_brand_preview.execute({
      brand: parsePresentationBrand({ name: "Sample" }).context,
    });
    expect(progress).toEqual(["brand-preview"]);
    const registry = presentationToolRegistry(operations);
    expect(registry.presentation_brand_apply?.annotations).toMatchObject({
      effect: "write",
      destructive: true,
      requiresUserContext: true,
    });
    expect(registry.presentation_generate?.annotations).toMatchObject({
      effect: "write",
      destructive: true,
      idempotent: true,
    });
    const signal = AbortSignal.abort(new Error("cancelled"));
    await expect(
      operations.presentation_brand_preview.execute(
        { brand: parsePresentationBrand({ name: "Sample" }).context },
        signal,
      ),
    ).rejects.toThrow("cancelled");
  });

  it("reuses the authorized filesystem through the existing Mastra adapter", () => {
    const files = new MemoryFileSystem({ root: "/authorized" });
    const mount = presentationWorkflowFilesystem({
      durability: "durable",
      files,
      pool: { connect: async () => ({}) } as never,
      namespace: "host",
      topology: "single-host",
      storageConsistency: "complete-read-after-write",
      workflowStorage: { verifyDurable: async () => {} },
      renderers: {
        native: true,
        html: true,
        pptx: true,
        pdf: { available: false, browser: "unavailable" },
      },
      limits: {
        maxDocumentBytes: 1,
        maxAssetBytes: 1,
        maxArtifactBytes: 1,
        maxConcurrentExports: 1,
        overallDeadlineMs: 1,
        stageDeadlineMs: 1,
        rendererDeadlineMs: 1,
        statusRequestDeadlineMs: 1,
      },
    });
    expect(mount.basePath).toBe(files.root);
    expect(mount.provider).toBe(files.backend);
  });
});
