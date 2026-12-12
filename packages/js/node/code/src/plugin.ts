/**
 * Native OpenCode plugin for direct Databricks Unified Responses inference.
 *
 * @module
 */

import { createAuthClient } from "@dbx-tools/auth";
import {
  AiDecideActivityTracker,
  createModelClient,
  selectWithAiDecide,
  unifiedResponsesBaseUrl,
} from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import type { Model, Plugin } from "@opencode/plugin";

import { resolveCodeConfig, workspaceApiUrl } from "./config.ts";
import { openCodeSessionRoutingMessages } from "./messages.ts";
import { createCodeProfilePool } from "./profiles.ts";
import { codeModel, codeModels, registeredModels, type CodeModel } from "./registry.ts";
import { reuseAffinity, routingTurn, selectorObjective, type CodeAffinity } from "./routing.ts";
import {
  CODE_AUTH_MARKER,
  CODE_PROVIDER_ID,
  CODE_RESPONSES_DRIVER,
  codeSelector,
} from "./selectors.ts";
import { validateResponsesRequest } from "./transport.ts";
import { OPENCODE_VERSION } from "./version.ts";

const AFFINITY_PREFIX = "dbx-tools.code/affinity/";

/** OpenCode owns execution, tools, permissions, history, subagents, and compaction. */
const codePlugin: Plugin.Plugin = {
  id: "dbx-tools.code",
  async setup(ctx) {
    const config = resolveCodeConfig(ctx.options);
    const auth = await createAuthClient({
      ...(config.profile ? { profile: config.profile } : {}),
      ...(config.host ? { host: config.host } : {}),
      ...(config.accessToken ? { accessToken: config.accessToken } : {}),
      ...(config.configFile ? { configFile: config.configFile } : {}),
    });
    const modelClient = await createModelClient({ authClient: auth });
    const baseUrl = config.responsesBaseUrl
      ? workspaceApiUrl(config.responsesBaseUrl, auth.host)
      : unifiedResponsesBaseUrl(auth.host);
    const registrations: Array<{ dispose(): Promise<void> }> = [];
    const activity = new AiDecideActivityTracker();
    let models: CodeModel[] = [];

    try {
      const profilePool = await createCodeProfilePool({
        primary: auth,
        fallbackProfiles: config.fallbackProfiles,
        configFile: config.configFile,
      });
      const endpoints = await modelClient.listModels();
      registrations.push(
        await ctx.provider.transform((editor) => {
          const source = editor.get(CODE_PROVIDER_ID);
          if (!source) {
            throw new Error(
              `OpenCode ${OPENCODE_VERSION} did not provide its native Databricks provider template.`,
            );
          }
          models = codeModels(
            allowedEndpoints(endpoints, config.allowedModels),
            [...source.models.values()],
            baseUrl,
          );
          editor.update(CODE_PROVIDER_ID, (provider) => {
            provider.activation = "enabled";
            provider.package = CODE_RESPONSES_DRIVER;
            provider.compatibility = { supportsPromptCacheKey: false };
            provider.settings = {
              ...(provider.settings?.cache ? { cache: provider.settings.cache } : {}),
              apiKey: CODE_AUTH_MARKER,
              baseURL: baseUrl,
              compaction: { type: "summary" },
              transport: "http",
            };
            provider.body = undefined;
            provider.headers = undefined;
          });
          editor.models.set(CODE_PROVIDER_ID, registeredModels(models));
        }),
      );
      registrations.push(
        await ctx.model.transform((editor) => {
          for (const model of editor.list(CODE_PROVIDER_ID)) {
            editor.update(CODE_PROVIDER_ID, model.id, (item) => {
              item.package = CODE_RESPONSES_DRIVER;
              item.compatibility = { supportsPromptCacheKey: false };
              item.settings = {
                ...item.settings,
                baseURL: baseUrl,
                compaction: { type: "summary" },
              };
            });
          }
        }),
      );

      const pending = new Map<string, Promise<CodeAffinity>>();
      registrations.push(
        await ctx.session.hook(
          "experimental.model.resolve",
          async (event) => {
            const selector = codeSelector(event.model.id);
            if (event.model.providerID !== CODE_PROVIDER_ID || !selector) return;
            const context = await ctx.session.context({ sessionID: event.sessionID });
            const turn = routingTurn(context);
            const affinity = await readAffinity(ctx, event.sessionID);
            const available = new Set(models.map(({ info }) => String(info.id)));

            if (event.kind !== "primary") {
              const auxiliary = auxiliaryModel(event.kind, models, config.auxiliaryModel);
              if (!auxiliary || !available.has(auxiliary)) {
                throw new Error(`No eligible Databricks model is available for ${event.kind}.`);
              }
              event.model = realModelRef(event.model, auxiliary);
              return;
            }

            const reusable = reuseAffinity(affinity, selector.id, turn, config.routingMode);
            if (reusable && available.has(reusable.model)) {
              event.model = realModelRef(event.model, reusable.model, reusable.reasoningEffort);
              return;
            }

            const key = `${event.sessionID}/${selector.id}/${config.routingMode === "session" ? "session" : turn}`;
            let task = pending.get(key);
            if (!task) {
              task = selectAffinity(
                auth,
                models,
                selector.id,
                turn,
                context,
                affinity,
                activity,
                config.routingTimeoutMs,
              );
              pending.set(key, task);
            }
            try {
              const selected = await task;
              if (!available.has(selected.model)) {
                throw new Error(
                  "AI Decide selected a model outside the current OpenCode registry.",
                );
              }
              const stored = {
                selector: selected.selector,
                turn: selected.turn,
                model: selected.model,
                ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
              };
              await ctx.storage.set(`${AFFINITY_PREFIX}${event.sessionID}`, stored);
              event.model = realModelRef(event.model, selected.model, selected.reasoningEffort);
            } finally {
              if (pending.get(key) === task) pending.delete(key);
            }
          },
          { providerID: CODE_PROVIDER_ID },
        ),
      );
      registrations.push(
        await ctx.session.hook(
          "model.request",
          async (event) => {
            if (codeSelector(event.model.id)) {
              throw new Error("Virtual Databricks selector reached inference unresolved.");
            }
            if (!codeModel(models, event.model.id)) {
              throw new Error("Databricks inference model is outside the current registry.");
            }
            event.baseURL = baseUrl;
            replaceAuthHeaders(event.headers, await auth.headers({ login: false }));
          },
          { providerID: CODE_PROVIDER_ID },
        ),
      );
      registrations.push(
        await ctx.session.hook(
          "http.request",
          async (event) => {
            const model = codeModel(models, event.model.id);
            if (!model) {
              throw new Error("Databricks outbound model is outside the current registry.");
            }
            await validateResponsesRequest(event.request, baseUrl, model.service);
            if (profilePool) {
              event.response = await profilePool.send(event.request, model.service, (response) =>
                activity.record(model.endpoint.name, response.status),
              );
              return;
            }
            replaceRequestAuth(event.request.headers, await auth.headers({ login: false }));
          },
          { providerID: CODE_PROVIDER_ID },
        ),
      );
      registrations.push(
        await ctx.session.hook(
          "http.response",
          async (event) => {
            if (profilePool) return;
            const model = codeModel(models, event.model.id);
            if (!model) {
              throw new Error("Databricks response model is outside the current registry.");
            }
            activity.record(model.endpoint.name, event.response.status);
          },
          { providerID: CODE_PROVIDER_ID },
        ),
      );
    } catch (error) {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await modelClient.close();
      throw error;
    }

    return async () => {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      await modelClient.close();
    };
  },
};

export default codePlugin;

async function selectAffinity(
  auth: Awaited<ReturnType<typeof createAuthClient>>,
  models: readonly CodeModel[],
  selector: string,
  turn: string,
  messages: Parameters<typeof openCodeSessionRoutingMessages>[0],
  affinity: CodeAffinity | undefined,
  activity: AiDecideActivityTracker,
  timeoutMs: number,
): Promise<CodeAffinity> {
  const objective = selectorObjective(selector);
  if (!objective) throw new Error(`Unknown Databricks selector ${selector}.`);
  const result = await selectWithAiDecide({
    client: auth,
    context: {
      routingMessages: openCodeSessionRoutingMessages(messages),
      ...(affinity ? { currentModel: affinity.model } : {}),
    },
    candidates: models.map(({ endpoint }) => {
      const recentActivity = activity.snapshot(endpoint.name);
      return {
        endpoint,
        route: {
          id: CODE_PROVIDER_ID,
          description: "Direct Databricks Unified Responses through OpenCode",
        },
        ...(recentActivity ? { recentActivity } : {}),
      };
    }),
    objective,
    requirements: { requiresTools: true },
    timeoutMs,
    validateSelection: ({ endpoint }) =>
      models.some(({ endpoint: candidate }) => candidate.name === endpoint.name),
  });
  return {
    selector,
    turn,
    model: result.endpoint.name,
    ...(result.reasoningEffort ? { reasoningEffort: result.reasoningEffort } : {}),
    observation: result.observation,
  };
}

function allowedEndpoints(
  endpoints: readonly ServingEndpointSummary[],
  allowed: readonly string[] | undefined,
): ServingEndpointSummary[] {
  if (!allowed) return [...endpoints];
  const names = new Set(allowed);
  return endpoints.filter(
    (endpoint) =>
      names.has(endpoint.name) ||
      Boolean(endpoint.modelServiceName && names.has(endpoint.modelServiceName)),
  );
}

function auxiliaryModel(
  kind: "compaction" | "title" | "generate",
  models: readonly CodeModel[],
  configured: string | undefined,
): string | undefined {
  if (kind !== "compaction" && configured && models.some(({ info }) => info.id === configured)) {
    return configured;
  }
  const ordered = [...models].sort((left, right) => {
    const quality = (right.endpoint.profile?.quality ?? 0) - (left.endpoint.profile?.quality ?? 0);
    if (kind === "compaction") return quality;
    return (
      (left.endpoint.profile?.cost ?? Number.POSITIVE_INFINITY) -
      (right.endpoint.profile?.cost ?? Number.POSITIVE_INFINITY)
    );
  });
  return ordered[0]?.endpoint.name;
}

function realModelRef(current: Model.Ref, id: string, reasoningEffort?: string): Model.Ref {
  return {
    ...current,
    id: id as Model.ID,
    ...(reasoningEffort ? { variant: reasoningEffort as Model.VariantID } : { variant: undefined }),
  };
}

async function readAffinity(
  ctx: Plugin.Context,
  sessionID: string,
): Promise<CodeAffinity | undefined> {
  const value = await ctx.storage.get(`${AFFINITY_PREFIX}${sessionID}`);
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (
    typeof record.selector !== "string" ||
    typeof record.turn !== "string" ||
    typeof record.model !== "string"
  ) {
    return undefined;
  }
  return {
    selector: record.selector,
    turn: record.turn,
    model: record.model,
    ...(typeof record.reasoningEffort === "string"
      ? { reasoningEffort: record.reasoningEffort }
      : {}),
  };
}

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
