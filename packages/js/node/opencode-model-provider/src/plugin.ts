/** Native OpenCode providers backed directly by Databricks workspace models. */

import { createAuthClient, type AuthClient } from "@dbx-tools/auth";
import {
  createModelClient,
  modelCapabilityLevel,
  modelServiceName,
  unifiedResponsesBaseUrl,
} from "@dbx-tools/model";
import { log, mapConcurrent, sleep } from "@dbx-tools/shared-core";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Plugin } from "@opencode/plugin";

import { OpenCodeEvents } from "./_events.ts";
import {
  profileModelPrefixes,
  resolveDatabricksProviderConfig,
  workspaceApiUrl,
} from "./config.ts";
import { aiDecideReady, registerLiveDatabricksRoutingCatalog } from "./live-models.ts";
import {
  DATABRICKS_PROVIDER_PREFIX,
  DATABRICKS_RESPONSES_DRIVER,
  databricksProviderModels,
  type DatabricksProviderModel,
} from "./registry.ts";
import {
  codeSelectors,
  eligibleModelTierDefinitions,
  isCodeSelectorModel,
  selectorModels,
} from "./selectors.ts";
import { validateResponsesRequest } from "./transport.ts";

const logger = log.logger("opencode/model-provider");
// Leave time for OpenCode to build its initial model list within its five-second window.
const GATEWAY_GRACE_MS = 2_500;
// Full inventories can take over 20 seconds. This does not extend the initial model wait.
const GATEWAY_DISCOVERY_TIMEOUT_MS = 45_000;

interface ProviderRuntime {
  readonly auth: AuthClient;
  readonly baseUrl: string;
  endpoints: readonly ServingEndpointSummary[];
  readonly modelPrefix: string;
  models: readonly DatabricksProviderModel[];
}

/** Native Databricks model-provider plugin. */
const databricksModelProviderPlugin = Plugin.define({
  id: "dbx-tools.opencode-model-provider",
  async setup(ctx) {
    const config = resolveDatabricksProviderConfig(ctx.options);
    const profiles = config.profiles?.length ? [...new Set(config.profiles)] : [""];
    const prefixes = profileModelPrefixes(profiles);
    const managedModels = new Map<
      string,
      { runtime: ProviderRuntime; model: DatabricksProviderModel }
    >();
    const managedModel = (ref: Pick<Model.Info, "providerID" | "id">) => {
      if (ref.providerID !== DATABRICKS_PROVIDER_PREFIX) return;
      const binding = managedModels.get(ref.id);
      if (!binding && config.nativeProfile && ref.id.startsWith("system.ai.")) {
        throw new Error(
          `Native Databricks model ${ref.id} is unavailable in nativeProfile ${config.nativeProfile}.`,
        );
      }
      return binding;
    };
    const events = new OpenCodeEvents();
    const watching = new AbortController();
    const liveCatalog = registerLiveDatabricksRoutingCatalog(ctx.location, events);
    const clients: Awaited<ReturnType<typeof createModelClient>>[] = [];
    const registrations: Array<{ dispose(): Promise<void> }> = [];
    const pending: Array<() => Promise<boolean>> = [];
    const timer = new AbortController();
    let disposed = false;
    let setupComplete = false;
    let registryPublished = false;
    let discoveryPending = 0;
    let ready = false;
    let initialize!: (failure: { error: unknown } | undefined) => void;
    const initialization = new Promise<{ error: unknown } | undefined>((resolve) => {
      initialize = resolve;
    });
    const completeInitialization = () => {
      if (disposed || !setupComplete || !registryPublished || discoveryPending > 0) return;
      ready = true;
      initialize(undefined);
    };
    const dispose = async () => {
      disposed = true;
      if (!ready) {
        initialize({
          error: new Error("Databricks discovery stopped before readiness."),
        });
      }
      watching.abort();
      events.close();
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await Promise.allSettled(clients.map((client) => client.close()));
      liveCatalog.dispose();
    };
    const allowed = (endpoint: ServingEndpointSummary) =>
      !config.allowedModels ||
      config.allowedModels.includes(endpoint.name) ||
      Boolean(
        endpoint.modelServiceName && config.allowedModels.includes(endpoint.modelServiceName),
      );

    try {
      registrations.push(
        await ctx.session.hook("prompt", async ({ sessionID }) => {
          if (ready) return;
          const session = await ctx.session.get({ sessionID });
          if (session.model && session.model.providerID !== DATABRICKS_PROVIDER_PREFIX) return;
          // A persisted selection can arrive before the live inventory. Wait for
          // discovery instead of letting OpenCode reject it as an absent route.
          const timeout = new AbortController();
          try {
            const failed = await Promise.race([
              initialization,
              sleep(GATEWAY_DISCOVERY_TIMEOUT_MS, timeout.signal).then(() => ({
                error: new Error(
                  "Databricks model discovery is not ready; check provider plugin setup.",
                ),
              })),
            ]);
            if (failed) throw failed.error;
          } finally {
            timeout.abort();
          }
        }),
      );
      if (config.includeSelectors) {
        registrations.push(
          await ctx.provider.transform((editor) => {
            if (!aiDecideReady(ctx.location)) {
              editor.models.set(DATABRICKS_PROVIDER_PREFIX, []);
            }
          }),
        );
      }
      const grace = sleep(GATEWAY_GRACE_MS, timer.signal).catch(() => undefined);
      const runtimes = await mapConcurrent(
        profiles,
        async (profile, position): Promise<ProviderRuntime> => {
          const auth = await createAuthClient({
            ...(profile ? { profile } : {}),
            ...(config.host ? { host: config.host } : {}),
            ...(config.accessToken ? { accessToken: config.accessToken } : {}),
            ...(config.configFile ? { configFile: config.configFile } : {}),
          });
          const client = await createModelClient({ authClient: auth });
          clients[position] = client;
          const full = client.listModels(false, {
            measureEmbeddingDimensions: false,
            modelServiceTimeoutMs: GATEWAY_DISCOVERY_TIMEOUT_MS,
          });
          const listed = await Promise.race([full, grace]);
          const endpoints =
            listed ??
            (await client.listModels(false, {
              measureEmbeddingDimensions: false,
              includeModelServices: false,
            }));
          const baseUrl = config.responsesBaseUrl
            ? workspaceApiUrl(config.responsesBaseUrl, auth.host)
            : unifiedResponsesBaseUrl(auth.host);
          const modelPrefix = prefixes.get(profile)!;
          const runtime: ProviderRuntime = {
            auth,
            baseUrl,
            endpoints: endpoints.filter(allowed),
            modelPrefix,
            models: [],
          };
          if (!listed) {
            pending.push(async () => {
              const complete = (await full).filter(allowed);
              if (disposed || !complete.some((endpoint) => endpoint.unityGatewayOnly)) return false;
              runtime.endpoints = complete;
              return true;
            });
          }
          return runtime;
        },
        { concurrency: 2 },
      );

      discoveryPending = pending.length;
      const index = await clients[0]!.catalogIndex();
      registrations.push(
        await ctx.provider.transform((editor) => {
          const native = editor.get(DATABRICKS_PROVIDER_PREFIX);
          if (!native) {
            throw new Error("OpenCode did not provide its Databricks provider template.");
          }
          const allDefinitions = index.catalog.selection?.definitions ?? [];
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
          // Classify the union once. The index supplies facts, never permission to add a route.
          const routes = runtimes
            .flatMap(({ models }) => models)
            .filter(({ info, service }) => {
              const configured = existing.find((model) => model.id === info.id);
              return (
                !configured ||
                (configured.modelID === service &&
                  configured.enabled &&
                  configured.status === "active" &&
                  configured.capabilities.tools &&
                  configured.capabilities.input.includes("text") &&
                  configured.capabilities.output.includes("text") &&
                  configured.limit.context > 0 &&
                  configured.limit.output > 0)
              );
            });
          const canonical = new Map(
            routes.map(({ service }) => [service, index.resolve(service)?.record.id]),
          );
          const allowed = new Map(
            [...canonical.values()].flatMap((id) => (id ? [[id, id] as const] : [])),
          );
          const scoped = index.selection({}, allowed);
          const floors = new Map(
            (index.catalog.selection?.thresholds ?? []).flatMap(({ tier, values }) =>
              values.capability_level === undefined
                ? []
                : [[tier, values.capability_level] as const],
            ),
          );
          const modelEntries = routes.map(({ endpoint, info, service }) => {
            const id = canonical.get(service);
            const facts = id ? scoped.models[id] : undefined;
            const catalog = { ...endpoint.catalog!, evidence: facts?.evidence ?? [] };
            const level = modelCapabilityLevel({ ...endpoint, catalog });
            // Capability selectors are public minimums. Other objectives use the allowed cohort.
            catalog.tiers = [
              ...(facts?.tiers ?? []).filter(({ tier }) => !floors.has(tier)),
              ...(id ? (index.catalog.models[id]?.tiers ?? []) : []).filter(
                ({ tier, basis }) =>
                  level !== undefined &&
                  (basis === "measured" || basis == null) &&
                  level >= (floors.get(tier) ?? Infinity),
              ),
            ];
            return [info.id, { ...endpoint, catalog }] as const;
          });
          const definitions = eligibleModelTierDefinitions(
            scoped.selection?.definitions ?? allDefinitions,
            modelEntries.map(([, endpoint]) => endpoint),
          );
          const selectors = codeSelectors(definitions);
          liveCatalog.replace({
            models: new Map(modelEntries),
            definitions,
          });
          managedModels.clear();
          const added = new Set(additions.map(({ id }) => id));
          for (const runtime of runtimes) {
            for (const model of runtime.models) {
              if (added.has(model.info.id)) {
                managedModels.set(model.info.id, { runtime, model });
              }
            }
          }
          const nativeRuntime = config.nativeProfile
            ? runtimes[profiles.indexOf(config.nativeProfile)]
            : undefined;
          const retained = existing.map((model) => {
            if (
              !nativeRuntime ||
              !model.id.startsWith("system.ai.") ||
              !model.enabled ||
              model.status !== "active" ||
              !model.capabilities.tools ||
              !model.capabilities.input.includes("text") ||
              !model.capabilities.output.includes("text")
            ) {
              return model;
            }
            const route = nativeRuntime.models.find(({ service }) => service === model.modelID);
            // Never use a different profile when this native service is unavailable.
            if (!route) return { ...model, enabled: false };
            const info: Model.Info = {
              ...model,
              package: DATABRICKS_RESPONSES_DRIVER,
              compatibility: route.info.compatibility,
              settings: { ...model.settings, ...route.info.settings },
            };
            managedModels.set(info.id, { runtime: nativeRuntime, model: { ...route, info } });
            return info;
          });
          if (config.includeSelectors && !aiDecideReady(ctx.location)) {
            editor.models.set(DATABRICKS_PROVIDER_PREFIX, []);
            return;
          }
          editor.update(DATABRICKS_PROVIDER_PREFIX, (provider) => {
            provider.activation = "enabled";
          });
          const combined = [...retained, ...additions];
          const real = combined.filter((model) => modelEntries.some(([id]) => id === model.id));
          const selectorStubs =
            config.includeSelectors && real.length > 0
              ? selectorModels(selectors, real[0]!, {
                  context: Math.min(...real.map(({ limit }) => limit.context)),
                  output: Math.min(...real.map(({ limit }) => limit.output)),
                })
              : [];
          editor.models.set(DATABRICKS_PROVIDER_PREFIX, [...selectorStubs, ...combined]);
          registryPublished = true;
          completeInitialization();
        }),
      );
      registrations.push(
        await ctx.session.hook("model.request", async (event) => {
          const binding = managedModel(event.model);
          if (!binding) return;
          const { runtime } = binding;
          event.baseURL = runtime.baseUrl;
          replaceAuthHeaders(event.headers, await runtime.auth.headers({ login: false }));
        }),
      );
      registrations.push(
        await ctx.session.hook("http.request", async (event) => {
          const binding = managedModel(event.model);
          if (!binding) return;
          const { runtime, model } = binding;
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
          events.start(event, model.endpoint.name, runtimes.indexOf(runtime));
        }),
        await ctx.session.hook("http.response", (event) => events.response(event)),
      );
      const observeExecutions = async () => {
        for await (const event of ctx.event.subscribe({
          types: [
            "session.execution.succeeded",
            "session.execution.failed",
            "session.execution.interrupted",
            "session.deleted",
          ],
          signal: watching.signal,
        })) {
          events.clear(
            event.data.sessionID,
            event.type === "session.execution.interrupted" || event.type === "session.deleted",
          );
        }
      };
      void observeExecutions().catch(() => {
        /* Host shutdown closes subscriptions. */
      });
      // Re-run the native transform when slow gateway-only services arrive. Never publish
      // a partial selector set without its concrete models or write after disposal.
      for (const finish of pending) {
        void finish()
          .then(async (changed) => {
            if (changed && !disposed) await ctx.provider.reload();
          })
          .catch(() => {
            if (!disposed) logger.warn("Could not refresh the OpenCode gateway model list");
          })
          .finally(() => {
            discoveryPending -= 1;
            completeInitialization();
          });
      }
      setupComplete = true;
      completeInitialization();
    } catch (error) {
      initialize({ error });
      await dispose();
      throw error;
    } finally {
      timer.abort();
    }
    return dispose;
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
