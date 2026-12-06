/**
 * Image-generation model selection from the effective Databricks model catalog.
 *
 * @module
 */

import type { CatalogModelRecord, EffectiveModelCatalog } from "@dbx-tools/dbx-model-catalog";

/** One invocable image-generation model ranked for a workspace. */
export interface ImageGenerationModelCandidate {
  /** Endpoint or Unity Gateway model-service name used for invocation. */
  readonly modelId: string;
  /** Public catalog record used to prove image input/output support. */
  readonly catalog: CatalogModelRecord;
  /** Whether invocation uses a listed endpoint or a catalog pay-per-token model. */
  readonly source: "workspace-endpoint" | "model-service";
}

/** One accessible Unity Gateway service and the backing model identities it exposes. */
export interface AvailableImageModelService {
  /** Three-part model-service name used for invocation. */
  readonly modelId: string;
  /** Resource and destination identities used to match the public catalog. */
  readonly identities: readonly string[];
}

/** Return whether a catalog record can create images from text and image references. */
export function supportsImageGeneration(record: CatalogModelRecord): boolean {
  return (
    record.status === "active" &&
    record.type === "image" &&
    record.modalities.input.includes("text") &&
    record.modalities.output.includes("image")
  );
}

/**
 * Rank image-generation models available to one workspace.
 *
 * Live image endpoints are retained first. Accessible Unity Gateway model
 * services are then matched to image-capable public catalog records.
 */
export function imageGenerationModelCandidates(
  effective: EffectiveModelCatalog,
  availableModelServices: readonly AvailableImageModelService[] = [],
): ImageGenerationModelCandidate[] {
  const candidates: ImageGenerationModelCandidate[] = [];
  const represented = new Set<string>();

  for (const endpoint of Object.values(effective.endpoints)) {
    if (endpoint.state && endpoint.state !== "READY") continue;
    const model = effective.catalog.models[endpoint.name];
    if (!model) continue;
    const catalog: CatalogModelRecord = { ...model, id: endpoint.name };
    if (!supportsImageGeneration(catalog)) continue;
    represented.add(catalog.id);
    if (endpoint.match) represented.add(endpoint.match.id);
    candidates.push({ modelId: endpoint.name, catalog, source: "workspace-endpoint" });
  }

  for (const [id, model] of Object.entries(effective.catalog.models)) {
    const catalog: CatalogModelRecord = { ...model, id };
    if (represented.has(catalog.id) || !supportsImageGeneration(catalog)) continue;
    const identities = new Set(
      [catalog.id, ...catalog.aliases].map(normalizeModelServiceName).filter(Boolean),
    );
    const service = availableModelServices.find(({ identities: availableIdentities }) =>
      availableIdentities.some((identity) => identities.has(normalizeModelServiceName(identity))),
    );
    if (service) candidates.push({ modelId: service.modelId, catalog, source: "model-service" });
  }

  return candidates.sort(compareImageGenerationCandidates);
}

function normalizeModelServiceName(value: string): string {
  return value.trim().replace(/^(?:model-services|models)\//, "");
}

function compareImageGenerationCandidates(
  left: ImageGenerationModelCandidate,
  right: ImageGenerationModelCandidate,
): number {
  if (left.source !== right.source) return left.source === "workspace-endpoint" ? -1 : 1;
  const leftEdits = left.catalog.use_cases.includes("image editing");
  const rightEdits = right.catalog.use_cases.includes("image editing");
  if (leftEdits !== rightEdits) return leftEdits ? -1 : 1;
  const leftRank = imageRank(left.catalog);
  const rightRank = imageRank(right.catalog);
  if (leftRank !== rightRank) return leftRank - rightRank;
  return right.catalog.id.localeCompare(left.catalog.id);
}

function imageRank(record: CatalogModelRecord): number {
  return Math.min(
    ...record.rankings
      .filter(({ domain }) => domain === "image_edit" || domain === "text_to_image")
      .map(({ rank }) => rank),
    Number.POSITIVE_INFINITY,
  );
}
