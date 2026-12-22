/** OpenCode provider models derived from live Databricks model summaries. */

import { modelFamily, modelFamilyRank, modelServiceName } from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Provider } from "@opencode/plugin";

/** Base OpenCode provider ID for Databricks models and selectors. */
export const DATABRICKS_PROVIDER_PREFIX = "databricks";
/** OpenCode Responses runtime used for Databricks Unified Responses. */
export const DATABRICKS_RESPONSES_DRIVER = "@opencode/ai/providers/openai-compatible/responses";

/** Registered real model and its Databricks model-service alias. */
export interface DatabricksProviderModel {
  readonly endpoint: ServingEndpointSummary;
  readonly info: Model.Info;
  readonly service: string;
}

/** Retain and order active tool-capable text models supported by Unified Responses. */
export function databricksProviderModels(
  providerID: string,
  endpoints: readonly ServingEndpointSummary[],
  native: readonly Model.Info[],
  baseUrl: string,
  modelPrefix = "",
): DatabricksProviderModel[] {
  return endpoints
    .flatMap((endpoint) => {
      const service = endpointService(endpoint);
      const template = nativeTemplate(endpoint, native);
      const context = endpoint.catalog?.limits?.context ?? template?.limit.context;
      const output = endpoint.catalog?.limits?.output ?? template?.limit.output;
      if (
        !service ||
        !supportedDatabricksEndpoint(endpoint) ||
        !context ||
        context <= 0 ||
        !output ||
        output <= 0
      ) {
        return [];
      }
      const base: Model.Info = template
        ? structuredClone(template)
        : Model.Info.default(Provider.ID.make(providerID), Model.ID.make(endpoint.name));
      const catalog = endpoint.catalog!;
      const resolvedEndpoint: ServingEndpointSummary = {
        ...endpoint,
        catalog: {
          ...catalog,
          limits: { ...catalog.limits, context, output },
        },
      };
      const publicID = modelPrefix ? `${modelPrefix}/${endpoint.name}` : endpoint.name;
      const info: Model.Info = {
        ...base,
        id: Model.ID.make(publicID),
        modelID: Model.ID.make(service),
        providerID: Provider.ID.make(providerID),
        canonical: undefined,
        name: endpoint.displayName ?? catalog.name,
        family: endpoint.family ? (endpoint.family as Model.Family) : base.family,
        package: DATABRICKS_RESPONSES_DRIVER,
        enabled: true,
        status: "active",
        compatibility: { supportsPromptCacheKey: false },
        settings: {
          ...(base.settings?.cache ? { cache: base.settings.cache } : {}),
          apiKey: "databricks-authenticated-by-request-hook",
          baseURL: baseUrl,
          compaction: { type: "summary" },
          transport: "http",
        },
        body: undefined,
        headers: undefined,
        capabilities: {
          tools: true,
          input: [...catalog.modalities.input],
          output: [...catalog.modalities.output],
          freeform: [],
        },
        variants: (endpoint.reasoningEfforts ?? []).map((effort) => ({
          id: effort as Model.VariantID,
          settings: { reasoningEffort: effort },
        })),
        limit: {
          context,
          output,
          ...(catalog.limits?.input ? { input: catalog.limits.input } : {}),
        },
        cost: openCodeCosts(endpoint),
      };
      return [{ endpoint: resolvedEndpoint, info, service }];
    })
    .sort((left, right) => {
      const family = familyRank(left) - familyRank(right);
      return (
        family ||
        String(left.info.name).localeCompare(String(right.info.name), undefined, { numeric: true })
      );
    });
}

function familyRank(model: DatabricksProviderModel): number {
  return modelFamilyRank(modelFamily(model.endpoint.family ?? model.endpoint.name) ?? "");
}

/** Shared eligibility for discovery and live OpenCode route validation. */
export function supportedDatabricksEndpoint(endpoint: ServingEndpointSummary): boolean {
  const catalog = endpoint.catalog;
  return Boolean(
    (!endpoint.state || endpoint.state.toUpperCase() === "READY") &&
    endpoint.modelSource !== "custom" &&
    endpoint.supportsTools !== false &&
    (!endpoint.task || endpoint.task === "llm/v1/chat") &&
    catalog &&
    catalog.type === "chat" &&
    catalog.status === "active" &&
    catalog.capabilities.tools === true &&
    catalog.modalities.input.includes("text") &&
    catalog.modalities.output.includes("text"),
  );
}

function endpointService(endpoint: ServingEndpointSummary): string | undefined {
  return [
    endpoint.modelServiceName,
    ...Object.values(endpoint.serviceNames ?? {}),
    ...(endpoint.catalog?.aliases ?? []),
  ]
    .map(modelServiceName)
    .find((identity): identity is string => Boolean(identity?.startsWith("system.ai.")));
}

function nativeTemplate(endpoint: ServingEndpointSummary, native: readonly Model.Info[]) {
  const raw = [
    endpoint.name,
    endpoint.modelServiceName,
    ...Object.values(endpoint.serviceNames ?? {}),
    ...(endpoint.catalog?.aliases ?? []),
  ];
  const identities = new Set([
    ...raw,
    ...raw.map(modelServiceName).filter((value): value is string => Boolean(value)),
  ]);
  return native.find(({ id, modelID }) => identities.has(id) || identities.has(modelID));
}

function openCodeCosts(endpoint: ServingEndpointSummary): Model.Cost[] {
  const price = endpoint.catalog?.price;
  const rates = (price?.aws?.USD ?? price?.azure?.USD ?? price?.gcp?.USD)?.rates;
  if (
    rates?.input === undefined ||
    rates.output === undefined ||
    rates.cache_read === undefined ||
    rates.cache_write === undefined
  ) {
    return [];
  }
  return [
    {
      input: rates.input as Model.Cost["input"],
      output: rates.output as Model.Cost["output"],
      cache: {
        read: rates.cache_read as Model.Cost["cache"]["read"],
        write: rates.cache_write as Model.Cost["cache"]["write"],
      },
    },
  ];
}
