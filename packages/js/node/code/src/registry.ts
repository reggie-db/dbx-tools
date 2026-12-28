/**
 * OpenCode model registry derived from live Databricks model summaries.
 *
 * @module
 */

import { modelFamily, modelFamilyRank, modelServiceName } from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { Model, Provider } from "@opencode/plugin";

import {
  CODE_PROVIDER_ID,
  CODE_RESPONSES_DRIVER,
  CODE_SELECTORS,
  type CodeSelector,
} from "./selectors.ts";

/** Registered real model and its required Databricks model-service alias. */
export interface CodeModel {
  readonly endpoint: ServingEndpointSummary;
  readonly info: Model.Info;
  readonly service: string;
}

/** Retain live GPT and Claude text/tool models with a real system.ai service. */
export function codeModels(
  endpoints: readonly ServingEndpointSummary[],
  native: readonly Model.Info[],
  baseUrl: string,
): CodeModel[] {
  return endpoints.flatMap((endpoint) => {
    const service = modelService(endpoint);
    if (!service || !supportedEndpoint(endpoint)) return [];
    const template = nativeTemplate(endpoint, native);
    const base: Model.Info = template
      ? structuredClone(template)
      : defaultModelInfo(CODE_PROVIDER_ID, endpoint.name);
    const catalog = endpoint.catalog!;
    const info: Model.Info = {
      ...base,
      id: endpoint.name as Model.ID,
      modelID: service as Model.ID,
      providerID: CODE_PROVIDER_ID as Provider.ID,
      canonical: undefined,
      name: endpoint.displayName ?? catalog.name,
      family: endpoint.family ? (endpoint.family as Model.Family) : base.family,
      package: CODE_RESPONSES_DRIVER,
      enabled: true,
      status: "active",
      compatibility: { supportsPromptCacheKey: false },
      settings: {
        ...(base.settings?.cache ? { cache: base.settings.cache } : {}),
        baseURL: baseUrl,
        compaction: { type: "summary" },
      },
      body: undefined,
      headers: undefined,
      capabilities: {
        tools: true,
        input: [...catalog.modalities.input],
        output: [...catalog.modalities.output],
        freeform: [],
      },
      variants: reasoningVariants(endpoint),
      limit: {
        context: catalog.limits!.context!,
        output: catalog.limits!.output!,
        ...(catalog.limits!.input ? { input: catalog.limits!.input } : {}),
      },
      cost: openCodeCosts(endpoint),
    };
    return [{ endpoint, info, service }];
  });
}

/** Order real models by the shared catalog family rank, preserving catalog order within each family. */
export function orderedCodeModels(models: readonly CodeModel[]): CodeModel[] {
  return [...models].sort((left, right) => {
    const leftFamily = modelFamily(left.endpoint.family ?? left.endpoint.name);
    const rightFamily = modelFamily(right.endpoint.family ?? right.endpoint.name);
    return modelFamilyRank(leftFamily ?? "") - modelFamilyRank(rightFamily ?? "");
  });
}

/** List AI Decide selectors first, followed by catalog-family-ordered models. */
export function registeredModels(models: readonly CodeModel[]): Model.Info[] {
  return [
    ...selectorModels(models),
    ...orderedCodeModels(models).map(({ info }) => info),
  ];
}

/** Add the five virtual AI Decide selectors beside the real models. */
export function selectorModels(models: readonly CodeModel[]): Model.Info[] {
  const template = models[0]?.info;
  if (!template) {
    throw new Error("No accessible Databricks GPT or Claude model supports Unified Responses.");
  }
  const context = Math.min(...models.map(({ info }) => info.limit.context));
  const output = Math.min(...models.map(({ info }) => info.limit.output));
  return CODE_SELECTORS.map((selector) => selectorModel(selector, template, context, output));
}

/** Resolve one registered real model by its public OpenCode ID. */
export function codeModel(models: readonly CodeModel[], id: string): CodeModel | undefined {
  return models.find(({ info }) => info.id === id);
}

function supportedEndpoint(endpoint: ServingEndpointSummary): boolean {
  const catalog = endpoint.catalog;
  return Boolean(
    catalog &&
    catalog.type === "chat" &&
    catalog.status === "active" &&
    catalog.capabilities.tools === true &&
    catalog.modalities.input.includes("text") &&
    catalog.modalities.output.includes("text") &&
    catalog.limits?.context &&
    catalog.limits.output &&
    (catalog.publisher === "OpenAI" || catalog.publisher === "Anthropic"),
  );
}

function modelService(endpoint: ServingEndpointSummary): string | undefined {
  return [
    endpoint.modelServiceName,
    ...Object.values(endpoint.serviceNames ?? {}),
    ...(endpoint.catalog?.aliases ?? []),
  ]
    .map(modelServiceName)
    .find((identity): identity is string => Boolean(identity?.startsWith("system.ai.")));
}

function nativeTemplate(
  endpoint: ServingEndpointSummary,
  native: readonly Model.Info[],
): Model.Info | undefined {
  const rawIdentities = [
    endpoint.name,
    endpoint.modelServiceName,
    ...Object.values(endpoint.serviceNames ?? {}),
    ...(endpoint.catalog?.aliases ?? []),
  ];
  const identities = new Set([
    ...rawIdentities,
    ...rawIdentities
      .map(modelServiceName)
      .filter((identity): identity is string => Boolean(identity)),
  ]);
  return native.find(({ id, modelID }) => identities.has(id) || identities.has(modelID));
}

function reasoningVariants(endpoint: ServingEndpointSummary): Model.Variant[] {
  return (endpoint.reasoningEfforts ?? []).map((effort) => ({
    id: effort as Model.VariantID,
    settings: { reasoningEffort: effort },
  }));
}

function openCodeCosts(endpoint: ServingEndpointSummary): Model.Cost[] {
  const prices = endpoint.catalog?.price;
  const price = prices?.aws?.USD ?? prices?.azure?.USD ?? prices?.gcp?.USD;
  const rates = price?.rates;
  if (
    price?.unit !== "per_million_tokens" ||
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

function selectorModel(
  selector: CodeSelector,
  template: Model.Info,
  context: number,
  output: number,
): Model.Info {
  return {
    ...structuredClone(template),
    id: selector.id as Model.ID,
    modelID: selector.id as Model.ID,
    name: `${selector.name} · ${selector.setting}`,
    variants: [],
    cost: [],
    limit: { context, output },
  };
}

function defaultModelInfo(providerID: string, id: string): Model.Info {
  return {
    id: id as Model.ID,
    modelID: id as Model.ID,
    providerID: providerID as Provider.ID,
    name: id,
    capabilities: { tools: true, input: ["text", "image"], output: ["text"] },
    variants: [],
    time: { released: 0 },
    cost: [],
    status: "active",
    enabled: true,
    limit: { context: 200_000, output: 32_000 },
  };
}
