import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  type CatalogModel,
  type CatalogModelRecord,
  type EffectiveModelCatalog,
  EFFECTIVE_CATALOG_CONTRACT_VERSION,
  parseEffectiveModelCatalog,
  PUBLISHED_CATALOG_SCHEMA_VERSION,
} from "@dbx-tools/dbx-model-catalog";

import { imageGenerationModelCandidates, supportsImageGeneration } from "../src/image.ts";
import { fixtureCatalogRecord } from "./fixtures/model-catalog/record.ts";

function imageRecord(id: string, overrides: Partial<CatalogModelRecord> = {}): CatalogModelRecord {
  return fixtureCatalogRecord(id, {
    type: "image",
    modalities: { input: ["text", "image"], output: ["text", "image"] },
    use_cases: ["image generation"],
    availability: {
      aws: { status: "active", serving_modes: ["pay_per_token"] },
      azure: { status: "active", serving_modes: ["pay_per_token"] },
      gcp: { status: "active", serving_modes: ["pay_per_token"] },
    },
    ...overrides,
  });
}

function catalogModel(record: CatalogModelRecord): CatalogModel {
  const { id: _id, ...model } = record;
  return model;
}

function effectiveCatalog(
  records: readonly CatalogModelRecord[],
  endpoints: EffectiveModelCatalog["endpoints"] = {},
): EffectiveModelCatalog {
  return parseEffectiveModelCatalog({
    contract_version: EFFECTIVE_CATALOG_CONTRACT_VERSION,
    catalog: {
      schema_version: PUBLISHED_CATALOG_SCHEMA_VERSION,
      updated_at: "2026-12-05T00:00:00Z",
      models: Object.fromEntries(records.map((record) => [record.id, catalogModel(record)])),
    },
    workspace: { status: "current", persistent: false },
    endpoints,
  });
}

describe("image-generation model selection", () => {
  it("recognizes active catalog records with text input and image output", () => {
    assert.equal(supportsImageGeneration(imageRecord("image-model")), true);
    assert.equal(supportsImageGeneration(imageRecord("retired", { status: "deprecated" })), false);
    assert.equal(
      supportsImageGeneration(
        imageRecord("text-only", { modalities: { input: ["text"], output: ["text"] } }),
      ),
      false,
    );
  });

  it("prefers live endpoints and adds accessible model services without duplicates", () => {
    const publicLive = imageRecord("databricks-live-image");
    const endpointLive = imageRecord("workspace-live-image");
    const editable = imageRecord("databricks-edit-image", {
      use_cases: ["image generation", "image editing"],
    });
    const azureOnly = imageRecord("databricks-azure-image", {
      availability: {
        azure: { status: "active", serving_modes: ["pay_per_token"] },
      },
    });
    const inactive = imageRecord("databricks-inactive-image", {
      availability: {
        aws: { status: "retired", serving_modes: ["pay_per_token"] },
      },
    });
    const effective = effectiveCatalog([publicLive, endpointLive, editable, azureOnly, inactive], {
      "workspace-live-image": {
        name: "workspace-live-image",
        kind: "serving_endpoint",
        state: "READY",
        source: "foundation",
        capabilities: {},
        identities: [],
        fields: {},
        match: {
          id: "databricks-live-image",
          kind: "model_service",
          value: "system.ai.databricks-live-image",
        },
      },
    });

    assert.deepEqual(
      imageGenerationModelCandidates(effective, [
        {
          modelId: "system.ai.edit-service",
          identities: ["models/system.ai.edit-image"],
        },
        {
          modelId: "system.ai.azure-service",
          identities: ["system.ai.azure-image"],
        },
      ]).map(({ modelId, source }) => ({ modelId, source })),
      [
        { modelId: "workspace-live-image", source: "workspace-endpoint" },
        {
          modelId: "system.ai.edit-service",
          source: "model-service",
        },
        {
          modelId: "system.ai.azure-service",
          source: "model-service",
        },
      ],
    );
  });
});
