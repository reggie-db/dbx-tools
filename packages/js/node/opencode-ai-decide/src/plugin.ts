/** Native OpenCode AI Decide selectors over registered Databricks providers. */

import { createAuthClient } from "@dbx-tools/auth";
import {
  AiDecideActivityTracker,
  selectWithAiDecide,
  type AiDecideCandidate,
} from "@dbx-tools/model";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Plugin, Provider } from "@opencode/plugin";

import { resolveOpenCodeAiDecideConfig } from "./config.ts";
import { openCodeSessionRoutingMessages } from "./messages.ts";
import {
  CodeAffinitySchema,
  reuseAffinity,
  routingTurn,
  selectorObjective,
  type CodeAffinity,
} from "./routing.ts";
import { CODE_PROVIDER_ID, CODE_SELECTORS, codeSelector } from "./selectors.ts";

const PROVIDER_ID = CODE_PROVIDER_ID;
const AFFINITY_PREFIX = "affinity/";

type RegisteredModel = Awaited<ReturnType<Plugin.Context["model"]["list"]>>["data"][number];

/** Native AI Decide selector plugin. */
const openCodeAiDecidePlugin = Plugin.define({
  id: "dbx-tools.opencode-ai-decide",
  async setup(ctx) {
    const config = resolveOpenCodeAiDecideConfig(ctx.options);
    const auth = await createAuthClient({
      ...(config.profiles?.[0] ? { profile: config.profiles[0] } : {}),
      ...(config.host ? { host: config.host } : {}),
      ...(config.accessToken ? { accessToken: config.accessToken } : {}),
      ...(config.configFile ? { configFile: config.configFile } : {}),
    });
    const activity = new AiDecideActivityTracker();
    const registrations: Array<{ dispose(): Promise<void> }> = [];
    const pending = new Map<string, Promise<CodeAffinity>>();

    registrations.push(
      await ctx.provider.transform((editor) => {
        const record = editor.get(PROVIDER_ID);
        const real = record ? [...record.models.values()].filter(isRealDatabricksModel) : [];
        const template = real[0];
        if (!template) return;
        const context = Math.min(...real.map(({ limit }) => limit.context));
        const output = Math.min(...real.map(({ limit }) => limit.output));
        editor.models.set(PROVIDER_ID, [
          ...CODE_SELECTORS.map((selector): Model.Info => ({
            ...structuredClone(template),
            id: Model.ID.make(selector.id),
            modelID: Model.ID.make(selector.id),
            providerID: Provider.ID.make(PROVIDER_ID),
            name: `${selector.name} · ${selector.setting}`,
            variants: [],
            cost: [],
            limit: { context, output },
          })),
          ...real,
        ]);
      }),
    );
    registrations.push(
      await ctx.session.hook("experimental.model.resolve", async (event) => {
        const selector =
          event.model.providerID === PROVIDER_ID ? codeSelector(event.model.id) : undefined;
        if (!selector) return;
        const messages = await ctx.session.context({ sessionID: event.sessionID });
        const turn = routingTurn(messages);
        const affinity = await readAffinity(ctx, event.sessionID);
        const real = (await ctx.model.list()).data.filter(isRealDatabricksModel);
        const available = new Set(real.map(modelKey));
        if (event.kind !== "primary") {
          const auxiliary = real[0];
          if (!auxiliary) {
            throw new Error(`No eligible Databricks model is available for ${event.kind}.`);
          }
          event.model = modelRef(event.model, auxiliary.providerID, auxiliary.id);
          return;
        }
        const reusable = reuseAffinity(affinity, selector.id, turn, config.routingMode);
        if (reusable && available.has(reusable.model)) {
          const target = parseModelKey(reusable.model);
          event.model = modelRef(
            event.model,
            target.providerID,
            target.id,
            reusable.reasoningEffort,
          );
          return;
        }
        const key = `${event.sessionID}/${selector.id}/${config.routingMode === "session" ? "session" : turn}`;
        let task = pending.get(key);
        if (!task) {
          task = selectAffinity(
            auth,
            selector.id,
            turn,
            messages,
            affinity,
            real,
            activity,
            config.routingTimeoutMs,
          );
          pending.set(key, task);
        }
        try {
          const selected = await task;
          if (!available.has(selected.model)) {
            throw new Error("AI Decide selected a model outside the current OpenCode registry.");
          }
          await ctx.storage.set(`${AFFINITY_PREFIX}${event.sessionID}`, {
            selector: selected.selector,
            turn: selected.turn,
            model: selected.model,
            ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
            ...(selected.observation ? { observation: selected.observation } : {}),
          });
          const target = parseModelKey(selected.model);
          event.model = modelRef(
            event.model,
            target.providerID,
            target.id,
            selected.reasoningEffort,
          );
        } finally {
          if (pending.get(key) === task) pending.delete(key);
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("model.request", async (event) => {
        if (event.model.providerID === PROVIDER_ID && codeSelector(event.model.id)) {
          throw new Error("Virtual Databricks selector reached inference unresolved.");
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("http.response", async (event) => {
        if (!isRealDatabricksRef(event.model)) return;
        activity.record(`${event.model.providerID}/${event.model.id}`, event.response.status);
      }),
    );
    return async () => {
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
    };
  },
});

export default openCodeAiDecidePlugin;

async function selectAffinity(
  auth: Awaited<ReturnType<typeof createAuthClient>>,
  selector: string,
  turn: string,
  messages: Parameters<typeof openCodeSessionRoutingMessages>[0],
  affinity: CodeAffinity | undefined,
  models: readonly RegisteredModel[],
  activity: AiDecideActivityTracker,
  timeoutMs: number,
): Promise<CodeAffinity> {
  const objective = selectorObjective(selector);
  if (!objective) throw new Error(`Unknown Databricks selector ${selector}.`);
  const candidates = models.map((model): AiDecideCandidate => {
    const key = modelKey(model);
    const endpoint: ServingEndpointSummary = {
      name: key,
      displayName: model.name,
      family: model.family,
      task: "llm/v1/chat",
      state: "READY",
      modelSource: "foundation",
      supportsTools: model.capabilities.tools,
      supportsStructuredOutput: true,
      reasoningEfforts: model.variants.map(({ id }) =>
        String(id),
      ) as ServingEndpointSummary["reasoningEfforts"],
    };
    const recentActivity = activity.snapshot(key);
    return {
      endpoint,
      route: { id: key, description: "Direct Databricks Unified Responses" },
      ...(recentActivity ? { recentActivity } : {}),
    };
  });
  const result = await selectWithAiDecide({
    client: auth,
    context: {
      routingMessages: openCodeSessionRoutingMessages(messages),
      ...(affinity ? { currentModel: affinity.model } : {}),
    },
    candidates,
    objective,
    requirements: { requiresTools: true },
    timeoutMs,
    validateSelection: ({ endpoint }) => models.some((model) => modelKey(model) === endpoint.name),
  });
  return {
    selector,
    turn,
    model: result.endpoint.name,
    ...(result.reasoningEffort ? { reasoningEffort: result.reasoningEffort } : {}),
    observation: result.observation,
  };
}

function isRealDatabricksModel(model: Model.Info | RegisteredModel): boolean {
  return (
    isRealDatabricksRef(model) &&
    model.enabled &&
    model.status === "active" &&
    model.capabilities.tools
  );
}

function isRealDatabricksRef(model: { providerID: string; id: string }): boolean {
  return model.providerID === PROVIDER_ID && !codeSelector(model.id);
}

function modelKey(model: { providerID: string; id: string }): string {
  return `${model.providerID}/${model.id}`;
}

function parseModelKey(value: string): { providerID: string; id: string } {
  const index = value.indexOf("/");
  if (index <= 0 || index === value.length - 1) throw new Error(`Invalid OpenCode model ${value}.`);
  return { providerID: value.slice(0, index), id: value.slice(index + 1) };
}

function modelRef(current: Model.Ref, providerID: string, id: string, variant?: string): Model.Ref {
  return {
    ...current,
    providerID: Provider.ID.make(providerID),
    id: Model.ID.make(id),
    ...(variant ? { variant: variant as Model.VariantID } : { variant: undefined }),
  };
}

async function readAffinity(
  ctx: Plugin.Context,
  sessionID: string,
): Promise<CodeAffinity | undefined> {
  const value = await ctx.storage.get(`${AFFINITY_PREFIX}${sessionID}`);
  const parsed = CodeAffinitySchema.safeParse(value);
  return parsed.success ? parsed.data : undefined;
}
