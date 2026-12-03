/**
 * Workspace-aware model selection wrappers.
 *
 * @module
 */
import type { ModelCatalogClient } from "@dbx-tools/dbx-model-catalog";
import type {
  ModelQuery,
  RankedModel,
  ResolvedModelSelection,
  ResolveModelInput,
} from "@dbx-tools/shared-model";
import { ModelClass } from "@dbx-tools/shared-model";

import { loadServingEndpointSummaries, type WorkspaceClientLike } from "./model-catalog.ts";
import { lookupModels, resolveModel } from "./selection.ts";

/** Intent passed to {@link selectModel}. */
export interface SelectModelInput extends ResolveModelInput {}

/** Query passed to {@link searchModels}. */
export interface SearchModelsInput extends ModelQuery {}

/** List and rank a workspace model catalogue. */
export async function searchModels(
  catalog: ModelCatalogClient,
  input: SearchModelsInput = {},
  workspaceClient?: WorkspaceClientLike,
): Promise<RankedModel[]> {
  const endpoints = await loadServingEndpointSummaries(catalog, workspaceClient, {
    measureEmbeddingDimensions: needsEmbeddingDimensions(input),
  });
  return lookupModels(endpoints, input);
}

/** List a workspace catalogue and resolve one model. */
export async function selectModel(
  catalog: ModelCatalogClient,
  input: SelectModelInput = {},
  workspaceClient?: WorkspaceClientLike,
): Promise<ResolvedModelSelection> {
  if (input.explicit !== undefined && input.fuzzy === false && !input.requiresTools) {
    return { modelId: input.explicit, source: "explicit" };
  }
  const endpoints = await loadServingEndpointSummaries(catalog, workspaceClient, {
    measureEmbeddingDimensions: needsEmbeddingDimensions(input),
  });
  return resolveModel(endpoints, input);
}

function needsEmbeddingDimensions(input: {
  readonly modelClass?: ResolveModelInput["modelClass"];
  readonly dimension?: ModelQuery["dimension"];
  readonly minDimension?: ModelQuery["minDimension"];
  readonly maxDimension?: ModelQuery["maxDimension"];
}): boolean {
  return (
    input.modelClass === ModelClass.Embedding ||
    input.dimension !== undefined ||
    input.minDimension !== undefined ||
    input.maxDimension !== undefined
  );
}
