/** Native OpenCode providers backed directly by Databricks workspace models. */

import { createAuthClient, type AuthClient } from "@dbx-tools/auth";
import { createModelClient, unifiedResponsesBaseUrl } from "@dbx-tools/model";
import { Plugin, Provider } from "@opencode/plugin";

import {
  profileModelPrefixes,
  resolveDatabricksProviderConfig,
  workspaceApiUrl,
} from "./config.ts";
import {
  DATABRICKS_PROVIDER_PREFIX,
  DATABRICKS_RESPONSES_DRIVER,
  databricksProviderModels,
  type DatabricksProviderModel,
} from "./registry.ts";
import { validateResponsesRequest } from "./transport.ts";

interface ProviderRuntime {
  readonly auth: AuthClient;
  readonly baseUrl: string;
  readonly models: readonly DatabricksProviderModel[];
}

/** Native Databricks model-provider plugin. */
const databricksModelProviderPlugin = Plugin.define({
  id: "dbx-tools.opencode-model-provider",
  async setup(ctx) {
    const config = resolveDatabricksProviderConfig(ctx.options);
    const profiles = config.profiles?.length ? [...new Set(config.profiles)] : [""];
    const prefixes = profileModelPrefixes(profiles);
    const runtimes: ProviderRuntime[] = [];
    const clients: Array<{ close(): Promise<void> }> = [];
    const registrations: Array<{ dispose(): Promise<void> }> = [];

    try {
      for (const profile of profiles) {
        const auth = await createAuthClient({
          ...(profile ? { profile } : {}),
          ...(config.host ? { host: config.host } : {}),
          ...(config.accessToken ? { accessToken: config.accessToken } : {}),
          ...(config.configFile ? { configFile: config.configFile } : {}),
        });
        const client = await createModelClient({ authClient: auth });
        clients.push(client);
        const endpoints = (await client.listModels()).filter((endpoint) =>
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
          models: databricksProviderModels(
            DATABRICKS_PROVIDER_PREFIX,
            endpoints,
            [],
            baseUrl,
            modelPrefix,
          ),
        });
      }

      registrations.push(
        await ctx.provider.transform((editor) => {
          const native = editor.get(DATABRICKS_PROVIDER_PREFIX);
          if (!native) {
            throw new Error("OpenCode did not provide its Databricks provider template.");
          }
          const providerBase = {
            ...structuredClone(native.provider),
            activation: "enabled" as const,
            package: DATABRICKS_RESPONSES_DRIVER,
            compatibility: { supportsPromptCacheKey: false },
            body: undefined,
            headers: undefined,
          };
          const primary = runtimes[0];
          if (!primary) throw new Error("No Databricks profile runtime is available.");
          editor.update(DATABRICKS_PROVIDER_PREFIX, (provider) =>
            Object.assign(provider, providerBase, {
              id: Provider.ID.make(DATABRICKS_PROVIDER_PREFIX),
              name: "Databricks",
              settings: {
                apiKey: "databricks-authenticated-by-request-hook",
                baseURL: primary.baseUrl,
                compaction: { type: "summary" as const },
                transport: "http" as const,
              },
            }),
          );
          editor.models.set(
            DATABRICKS_PROVIDER_PREFIX,
            runtimes.flatMap(({ models }) => models.map(({ info }) => info)),
          );
        }),
      );
      registrations.push(
        await ctx.session.hook("model.request", async (event) => {
          if (event.model.providerID !== DATABRICKS_PROVIDER_PREFIX) return;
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
          if (event.model.providerID !== DATABRICKS_PROVIDER_PREFIX) return;
          const runtime = runtimes.find(({ models }) =>
            models.some(({ info }) => info.id === event.model.id),
          );
          if (!runtime) throw new Error("Databricks model has no profile runtime.");
          const model = runtime.models.find(({ info }) => info.id === event.model.id);
          if (!model) {
            throw new Error("Databricks outbound model is outside the provider registry.");
          }
          await validateResponsesRequest(event.request, runtime.baseUrl, model.service);
          replaceRequestAuth(event.request.headers, await runtime.auth.headers({ login: false }));
        }),
      );
    } catch (error) {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await Promise.allSettled(clients.map(({ close }) => close()));
      throw error;
    }
    return async () => {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await Promise.allSettled(clients.map(({ close }) => close()));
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
