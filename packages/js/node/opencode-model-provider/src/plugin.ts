/** Native OpenCode providers backed directly by Databricks workspace models. */

import { createAuthClient, type AuthClient } from "@dbx-tools/auth";
import { createModelClient, modelServiceName, unifiedResponsesBaseUrl } from "@dbx-tools/model";
import type { SelectionFeed } from "@dbx-tools/dbx-model-catalog/browser";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Plugin } from "@opencode/plugin";

import {
  profileModelPrefixes,
  resolveDatabricksProviderConfig,
  workspaceApiUrl,
} from "./config.ts";
import { aiDecideReady, registerLiveDatabricksRoutingCatalog } from "./live-models.ts";
import {
  DATABRICKS_PROVIDER_PREFIX,
  databricksProviderModels,
  type DatabricksProviderModel,
} from "./registry.ts";
import {
  codeSelectors,
  eligibleModelGroupDefinitions,
  isCodeSelectorModel,
  selectorModels,
} from "./selectors.ts";
import { validateResponsesRequest } from "./transport.ts";

interface ProviderRuntime {
  readonly auth: AuthClient;
  readonly baseUrl: string;
  readonly endpoints: readonly ServingEndpointSummary[];
  readonly modelPrefix: string;
  readonly selection: SelectionFeed;
  models: readonly DatabricksProviderModel[];
}

/** Native Databricks model-provider plugin. */
const databricksModelProviderPlugin = Plugin.define({
  id: "dbx-tools.opencode-model-provider",
  async setup(ctx) {
    const config = resolveDatabricksProviderConfig(ctx.options);
    const profiles = config.profiles?.length ? [...new Set(config.profiles)] : [""];
    const prefixes = profileModelPrefixes(profiles);
    const runtimes: ProviderRuntime[] = [];
    const discoveredModels = new Set<string>();
    const liveCatalog = registerLiveDatabricksRoutingCatalog(ctx.location);
    const clients: Array<{ close(): Promise<void> }> = [];
    const registrations: Array<{ dispose(): Promise<void> }> = [];

    try {
      if (config.includeSelectors) {
        registrations.push(
          await ctx.provider.transform((editor) => {
            if (!aiDecideReady(ctx.location)) {
              editor.models.set(DATABRICKS_PROVIDER_PREFIX, []);
            }
          }),
        );
      }
      for (const profile of profiles) {
        const auth = await createAuthClient({
          ...(profile ? { profile } : {}),
          ...(config.host ? { host: config.host } : {}),
          ...(config.accessToken ? { accessToken: config.accessToken } : {}),
          ...(config.configFile ? { configFile: config.configFile } : {}),
        });
        const client = await createModelClient({ authClient: auth });
        clients.push(client);
        const [listed, selection] = await Promise.all([client.listModels(), client.selection()]);
        const endpoints = listed.filter((endpoint) =>
          config.allowedModels
            ? config.allowedModels.includes(endpoint.name) ||
              Boolean(
                endpoint.modelServiceName &&
                config.allowedModels.includes(endpoint.modelServiceName),
              )
            : true,
        );
        const baseUrl = config.responsesBaseUrl
          ? workspaceApiUrl(config.responsesBaseUrl, auth.host)
          : unifiedResponsesBaseUrl(auth.host);
        const modelPrefix = prefixes.get(profile)!;
        runtimes.push({
          auth,
          baseUrl,
          endpoints,
          modelPrefix,
          selection,
          models: [],
        });
      }

      registrations.push(
        await ctx.provider.transform((editor) => {
          const native = editor.get(DATABRICKS_PROVIDER_PREFIX);
          if (!native) {
            throw new Error("OpenCode did not provide its Databricks provider template.");
          }
          const allDefinitions = [
            ...new Map(
              runtimes
                .flatMap(({ selection }) => selection.selection?.definitions ?? [])
                .map((definition) => [definition.id, definition]),
            ).values(),
          ];
          const existing = [...native.models.values()]
            .filter((model) => !isCodeSelectorModel(model, allDefinitions))
            .map((model) => {
              // The native catalog owns both modelID and optional mode body fields.
              // Derive its upstream service from modelID, not the public picker ID.
              const service = modelServiceName(model.modelID ?? model.id);
              return service?.startsWith("system.ai.") && service !== model.modelID
                ? { ...model, modelID: Model.ID.make(service) }
                : model;
            });
          const reserved = new Set(existing.map(({ id }) => id));
          for (const runtime of runtimes) {
            runtime.models = databricksProviderModels(
              DATABRICKS_PROVIDER_PREFIX,
              runtime.endpoints,
              existing,
              runtime.baseUrl,
              runtime.modelPrefix,
            );
          }
          const additions = runtimes.flatMap(({ models }) =>
            models.map(({ info }) => info).filter(({ id }) => !reserved.has(id)),
          );
          const modelEntries = runtimes.flatMap(({ models }) =>
            models.map(({ endpoint, info }) => [info.id, endpoint] as const),
          );
          const definitions = eligibleModelGroupDefinitions(
            allDefinitions,
            modelEntries.map(([, endpoint]) => endpoint),
          );
          const selectors = codeSelectors(definitions);
          liveCatalog.replace({
            models: new Map(modelEntries),
            definitions,
          });
          discoveredModels.clear();
          for (const model of additions) discoveredModels.add(model.id);
          if (config.includeSelectors && !aiDecideReady(ctx.location)) {
            editor.models.set(DATABRICKS_PROVIDER_PREFIX, []);
            return;
          }
          editor.update(DATABRICKS_PROVIDER_PREFIX, (provider) => {
            provider.activation = "enabled";
          });
          const combined = [...existing, ...additions];
          const real = combined.filter(
            (model) => model.enabled && model.status === "active" && model.capabilities.tools,
          );
          const selectorStubs =
            config.includeSelectors && real.length > 0
              ? selectorModels(selectors, real[0]!, {
                  context: Math.min(...real.map(({ limit }) => limit.context)),
                  output: Math.min(...real.map(({ limit }) => limit.output)),
                })
              : [];
          editor.models.set(DATABRICKS_PROVIDER_PREFIX, [...selectorStubs, ...combined]);
        }),
      );
      registrations.push(
        await ctx.session.hook("model.request", async (event) => {
          if (
            event.model.providerID !== DATABRICKS_PROVIDER_PREFIX ||
            !discoveredModels.has(event.model.id)
          ) {
            return;
          }
          const runtime = runtimes.find(({ models }) =>
            models.some(({ info }) => info.id === event.model.id),
          );
          if (!runtime) throw new Error("Databricks model has no profile runtime.");
          const model = runtime.models.find(({ info }) => info.id === event.model.id);
          if (!model) {
            throw new Error("Databricks inference model is outside the provider registry.");
          }
          event.baseURL = runtime.baseUrl;
          replaceAuthHeaders(event.headers, await runtime.auth.headers({ login: false }));
        }),
      );
      registrations.push(
        await ctx.session.hook("http.request", async (event) => {
          if (
            event.model.providerID !== DATABRICKS_PROVIDER_PREFIX ||
            !discoveredModels.has(event.model.id)
          ) {
            return;
          }
          const runtime = runtimes.find(({ models }) =>
            models.some(({ info }) => info.id === event.model.id),
          );
          if (!runtime) throw new Error("Databricks model has no profile runtime.");
          const model = runtime.models.find(({ info }) => info.id === event.model.id);
          if (!model) {
            throw new Error("Databricks outbound model is outside the provider registry.");
          }
          const validated = await validateResponsesRequest(
            event.request,
            runtime.baseUrl,
            model.service,
          );
          if (validated.request !== event.request) event.request = validated.request;
          replaceRequestAuth(
            validated.request.headers,
            await runtime.auth.headers({ login: false }),
          );
        }),
      );
    } catch (error) {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await Promise.allSettled(clients.map(({ close }) => close()));
      liveCatalog.dispose();
      throw error;
    }
    return async () => {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await Promise.allSettled(clients.map(({ close }) => close()));
      liveCatalog.dispose();
    };
  },
});

export default databricksModelProviderPlugin;

function replaceAuthHeaders(
  target: Record<string, string>,
  headers: Readonly<Record<string, string>>,
): void {
  for (const key of Object.keys(target)) {
    if (key.toLowerCase() === "authorization") delete target[key];
  }
  Object.assign(target, headers);
}

function replaceRequestAuth(target: Headers, headers: Readonly<Record<string, string>>): void {
  target.delete("authorization");
  for (const [key, value] of Object.entries(headers)) target.set(key, value);
}
