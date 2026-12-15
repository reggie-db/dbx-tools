/** Native OpenCode AI Decide selectors over registered Databricks providers. */

import { createAuthClient } from "@dbx-tools/auth";
import {
  AiDecideActivityTracker,
  selectWithAiDecide,
  type AiDecideCandidate,
} from "@dbx-tools/model";
import {
  CODE_PROVIDER_ID,
  codeSelector,
  codeSelectors,
  isCodeSelectorModel,
  liveDatabricksRoutingCatalog,
  registerAiDecideReady,
  selectorModels,
  type CodeSelector,
  type LiveDatabricksRoutingCatalog,
} from "@dbx-tools/opencode-model-provider/api";
import type { ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Plugin, Provider } from "@opencode/plugin";

import { resolveOpenCodeAiDecideConfig } from "./config.ts";
import { openCodeSessionRoutingMessages } from "./messages.ts";
import {
  CodeAffinitySchema,
  CODE_SELECTION_METADATA_KEY,
  CodeSelectionSchema,
  hasOutputSince,
  isAvailabilityFailure,
  isAvailabilityStatus,
  outputCheckpoint,
  reuseAffinity,
  routingTurn,
  type CodeAffinity,
} from "./routing.ts";
const PROVIDER_ID = CODE_PROVIDER_ID;
const AFFINITY_PREFIX = "affinity/";
type RegisteredModel = Awaited<ReturnType<Plugin.Context["model"]["list"]>>["data"][number];

type ModelEligibility = Pick<RegisteredModel, "id" | "providerID" | "enabled" | "status"> & {
  readonly capabilities: Pick<RegisteredModel["capabilities"], "tools">;
};

interface PrimaryAttempt extends Pick<CodeAffinity, "selector" | "turn"> {
  readonly failed: Set<string>;
  model?: string;
  checkpoint?: ReturnType<typeof outputCheckpoint>;
}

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
    const attempts = new Map<string, PrimaryAttempt>();
    let providerPackage: string | undefined;

    registrations.push(
      await ctx.session.hook("experimental.model.resolve", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        const selector =
          event.model.providerID === PROVIDER_ID
            ? codeSelector(event.model.id, live?.definitions)
            : undefined;
        if (!selector) {
          if (event.kind === "primary") attempts.delete(event.sessionID);
          return;
        }
        const messages = await ctx.session.context({ sessionID: event.sessionID });
        const turn = routingTurn(messages);
        const affinity = await readAffinity(ctx, event.sessionID);
        const eligible = eligibleDatabricksModels(
          live,
          (await ctx.model.list()).data,
          selector.objective,
        );
        if (event.kind !== "primary") {
          const auxiliary = eligible.find((model) => activity.retryAfterMs(modelKey(model)) === 0);
          if (!auxiliary) {
            throw new Error(`No eligible Databricks model is available for ${event.kind}.`);
          }
          event.model = modelRef(event.model, auxiliary.providerID, auxiliary.id);
          return;
        }
        let attempt = attempts.get(event.sessionID);
        if (attempt?.turn !== turn || attempt.selector !== selector.id) {
          attempt = { selector: selector.id, turn, failed: new Set() };
          attempts.set(event.sessionID, attempt);
        }
        const real = eligible.filter(
          (model) =>
            !attempt.failed.has(modelKey(model)) && activity.retryAfterMs(modelKey(model)) === 0,
        );
        if (real.length === 0) {
          attempts.delete(event.sessionID);
          throw new Error("AI Decide exhausted the currently available Databricks models.");
        }
        const available = new Set(real.map(modelKey));
        attempt.checkpoint = outputCheckpoint(messages);
        const reusable = reuseAffinity(affinity, selector.id, turn, config.routingMode);
        if (reusable && available.has(reusable.model)) {
          attempt.model = reusable.model;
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
            selector,
            turn,
            messages,
            affinity,
            real,
            live?.models,
            activity,
            config.routingTimeoutMs,
            config.maxCandidates,
            providerPackage,
          );
          pending.set(key, task);
        }
        try {
          const selected = await task;
          if (!available.has(selected.model)) {
            throw new Error("AI Decide selected a model outside the current OpenCode registry.");
          }
          attempt.model = selected.model;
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
          const resolved = real.find((model) => modelKey(model) === selected.model);
          if (!resolved) {
            throw new Error("AI Decide selected a model outside the current OpenCode registry.");
          }
          await publishSelectionMetadata(ctx, event.sessionID, selector, selected, resolved);
        } finally {
          if (pending.get(key) === task) pending.delete(key);
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("model.request", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (
          event.model.providerID === PROVIDER_ID &&
          codeSelector(event.model.id, live?.definitions)
        ) {
          throw new Error("Virtual Databricks selector reached inference unresolved.");
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("http.response", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (!isRealDatabricksRef(event.model, live?.definitions)) return;
        const key = modelKey(event.model);
        activity.record(key, event.response.status);
        if (isAvailabilityStatus(event.response.status)) {
          activity.markUnavailable(key, config.failureCooldownMs);
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("retry", async (event) => {
        const attempt = attempts.get(event.sessionID);
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (
          !attempt ||
          !isRealDatabricksRef(event.model, live?.definitions) ||
          attempt.model !== modelKey(event.model) ||
          !isAvailabilityFailure(event.error)
        ) {
          return;
        }
        activity.markUnavailable(
          attempt.model,
          Math.max(config.failureCooldownMs, event.error.retryAfterMs ?? 0),
        );
        attempt.failed.add(attempt.model);
        const messages = await ctx.session.context({ sessionID: event.sessionID });
        if (
          routingTurn(messages) !== attempt.turn ||
          hasOutputSince(messages, attempt.checkpoint)
        ) {
          event.decision = { retry: false };
          attempts.delete(event.sessionID);
          return;
        }
        const selector = codeSelector(attempt.selector, live?.definitions);
        const remaining =
          selector !== undefined &&
          eligibleDatabricksModels(live, (await ctx.model.list()).data, selector.objective).some(
            (model) =>
              !attempt.failed.has(modelKey(model)) && activity.retryAfterMs(modelKey(model)) === 0,
          );
        event.decision = remaining ? { retry: true, delay: 0 } : { retry: false };
        if (!remaining) attempts.delete(event.sessionID);
      }),
    );
    registrations.push(
      await ctx.session.hook("experimental.idle", async (event) => {
        attempts.delete(event.sessionID);
      }),
    );
    const readiness = registerAiDecideReady(ctx.location);
    try {
      registrations.push(
        await ctx.provider.transform((editor) => {
          const record = editor.get(PROVIDER_ID);
          providerPackage = record?.provider.package;
          const registered = record ? [...record.models.values()] : [];
          const live = liveDatabricksRoutingCatalog(ctx.location);
          const selectors = codeSelectors(live?.definitions ?? []);
          const real = eligibleDatabricksModels(live, registered);
          const template = real[0];
          if (
            !template ||
            selectors.every(({ id }) => registered.some((model) => model.id === id))
          ) {
            return;
          }
          const context = Math.min(...real.map(({ limit }) => limit.context));
          const output = Math.min(...real.map(({ limit }) => limit.output));
          editor.models.set(PROVIDER_ID, [
            ...selectorModels(selectors, template, { context, output }),
            ...registered.filter((model) => !isCodeSelectorModel(model, live?.definitions)),
          ]);
        }),
      );
    } catch (error) {
      readiness.dispose();
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
      throw error;
    }
    return async () => {
      attempts.clear();
      readiness.dispose();
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
    };
  },
});

export default openCodeAiDecidePlugin;

async function selectAffinity(
  auth: Awaited<ReturnType<typeof createAuthClient>>,
  selector: CodeSelector,
  turn: string,
  messages: Parameters<typeof openCodeSessionRoutingMessages>[0],
  affinity: CodeAffinity | undefined,
  models: readonly RegisteredModel[],
  live: ReadonlyMap<string, ServingEndpointSummary> | undefined,
  activity: AiDecideActivityTracker,
  timeoutMs: number,
  maxCandidates: number,
  providerPackage: string | undefined,
): Promise<CodeAffinity> {
  const candidates = models.map((model): AiDecideCandidate => {
    const key = modelKey(model);
    const endpoint = routingEndpoint(model, live?.get(model.id));
    const recentActivity = activity.snapshot(key);
    const driver = model.package ?? providerPackage ?? model.providerID;
    const transport = model.settings?.transport;
    return {
      endpoint,
      route: {
        id: typeof transport === "string" ? `${driver}:${transport}` : driver,
        description: `Configured OpenCode transport ${driver}`,
      },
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
    objective: selector.objective,
    ...(selector.definition ? { modelGroupDefinition: selector.definition } : {}),
    requirements: { requiresTools: true },
    timeoutMs,
    maxCandidates,
    validateSelection: ({ endpoint }) => models.some((model) => modelKey(model) === endpoint.name),
  });
  return {
    selector: selector.id,
    turn,
    model: result.endpoint.name,
    ...(result.reasoningEffort ? { reasoningEffort: result.reasoningEffort } : {}),
    observation: result.observation,
  };
}

async function publishSelectionMetadata(
  ctx: Plugin.Context,
  sessionID: string,
  selector: CodeSelector,
  selection: CodeAffinity,
  model: RegisteredModel,
): Promise<void> {
  const metadata = selectionMetadata(selector, selection, model);
  await ctx.session
    .update({
      sessionID,
      metadata: { [CODE_SELECTION_METADATA_KEY]: metadata },
    })
    .catch(() => undefined);
}

function selectionMetadata(
  selector: CodeSelector,
  selection: CodeAffinity,
  model: RegisteredModel,
) {
  const variant = selection.reasoningEffort ? ` (${selection.reasoningEffort})` : "";
  return CodeSelectionSchema.parse({
    kind: "ai-decide.model-selected",
    text: `${selector.name} selected ${model.name}${variant}.`,
    selector: {
      id: selector.id,
      name: selector.name,
      objective: selector.objective,
    },
    turn: selection.turn,
    model: {
      providerID: model.providerID,
      id: model.id,
      name: model.name,
      ...(selection.reasoningEffort ? { variant: selection.reasoningEffort } : {}),
    },
    ...(selection.observation ? { observation: selection.observation } : {}),
  });
}

function isRealDatabricksModel(
  model: ModelEligibility,
  definitions: LiveDatabricksRoutingCatalog["definitions"] = [],
): boolean {
  return (
    isRealDatabricksRef(model, definitions) &&
    model.enabled &&
    model.status === "active" &&
    model.capabilities.tools
  );
}

function eligibleDatabricksModels<T extends ModelEligibility>(
  live: LiveDatabricksRoutingCatalog | undefined,
  models: readonly T[],
  objective: CodeSelector["objective"] = "automatic",
): T[] {
  return models.filter(
    (model) =>
      isRealDatabricksModel(model, live?.definitions) &&
      (live === undefined ||
        (live.models.has(model.id) &&
          (objective === "automatic" ||
            live.models.get(model.id)?.catalog?.tiers?.some(({ tier }) => tier === objective)))),
  );
}

function routingEndpoint(
  model: RegisteredModel,
  discovered: ServingEndpointSummary | undefined,
): ServingEndpointSummary {
  const reasoningEfforts = model.variants.map(({ id }) => String(id)) as NonNullable<
    ServingEndpointSummary["reasoningEfforts"]
  >;
  const supportsStructuredOutput =
    discovered?.supportsStructuredOutput ??
    discovered?.catalog?.capabilities.structured_output ??
    undefined;
  return {
    ...(discovered ? structuredClone(discovered) : {}),
    name: modelKey(model),
    displayName: model.name,
    family: model.family ?? discovered?.family,
    task: discovered?.task ?? "llm/v1/chat",
    state: discovered?.state ?? "READY",
    modelSource: discovered?.modelSource ?? "foundation",
    supportsTools: model.capabilities.tools,
    supportsStructuredOutput,
    reasoningEfforts: reasoningEfforts.length ? reasoningEfforts : discovered?.reasoningEfforts,
  };
}

function isRealDatabricksRef(
  model: { providerID: string; id: string; name?: string },
  definitions: LiveDatabricksRoutingCatalog["definitions"] = [],
): boolean {
  return model.providerID === PROVIDER_ID && !isCodeSelectorModel(model, definitions);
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
