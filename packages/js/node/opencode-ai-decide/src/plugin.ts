/** Native OpenCode AI Decide selectors over registered Databricks providers. */

import { createHash } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createAuthClient } from "@dbx-tools/auth";
import {
  AiDecideActivityTracker,
  selectWithAiDecide,
  type AiDecideCandidate,
  type AiDecideSelection,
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
const MAX_COOLDOWN_WAITS = 1;
type RegisteredModel = Awaited<ReturnType<Plugin.Context["model"]["list"]>>["data"][number];

type ModelEligibility = Pick<RegisteredModel, "id" | "providerID" | "enabled" | "status"> & {
  readonly capabilities: Pick<RegisteredModel["capabilities"], "tools">;
};

interface RoutingCandidate extends AiDecideCandidate {
  readonly models: readonly RegisteredModel[];
}

interface RoutingDecision {
  readonly selection: AiDecideSelection;
  readonly candidates: readonly RoutingCandidate[];
}

interface PrimaryAttempt extends Pick<CodeAffinity, "selector" | "turn"> {
  readonly failed: Set<string>;
  decision?: RoutingDecision;
  model?: string;
  checkpoint?: ReturnType<typeof outputCheckpoint>;
  waitingForCooldown?: boolean;
  cooldownWaits: number;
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
    const pending = new Map<string, Promise<RoutingDecision>>();
    const attempts = new Map<string, PrimaryAttempt>();
    const recoveryRequests = new WeakSet<Response>();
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
        const allModels = (await ctx.model.list()).data;
        const eligible = eligibleDatabricksModels(live, allModels, selector.objective);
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
          attempt = { selector: selector.id, turn, failed: new Set(), cooldownWaits: 0 };
          attempts.set(event.sessionID, attempt);
        }
        if (attempt.waitingForCooldown) {
          attempt.waitingForCooldown = false;
          for (const model of eligible) {
            if (activity.retryAfterMs(modelKey(model)) === 0) {
              attempt.failed.delete(modelKey(model));
            }
          }
        }
        const real = eligible.filter(
          (model) =>
            !attempt.failed.has(modelKey(model)) && activity.retryAfterMs(modelKey(model)) === 0,
        );
        if (real.length === 0) {
          if (eligible.length === 0) {
            attempts.delete(event.sessionID);
            throw new Error(
              `No compatible Databricks models are available for the ${selector.name} selector. Check workspace model access and selector requirements.`,
            );
          }
          const httpModels = eligible.filter((model) => model.settings?.transport !== "websocket");
          const recovering =
            httpModels.find((model) => modelKey(model) === affinity?.model) ?? httpModels[0];
          if (!recovering) {
            const retrySeconds = Math.ceil(
              Math.min(...eligible.map((model) => activity.retryAfterMs(modelKey(model)))) / 1000,
            );
            throw new Error(
              `All compatible Databricks WebSocket routes are cooling down. Retry in ${Math.max(1, retrySeconds)} seconds.`,
            );
          }
          attempt.model = modelKey(recovering);
          attempt.checkpoint = outputCheckpoint(messages);
          attempt.waitingForCooldown = true;
          event.model = modelRef(event.model, recovering.providerID, recovering.id);
          return;
        }
        attempt.checkpoint = outputCheckpoint(messages);
        const reusable = reuseAffinity(affinity, selector.id, turn, config.routingMode);
        const reusableModel = real.find((model) => modelKey(model) === reusable?.model);
        const reusableCandidate = reusableModel
          ? routingCandidates([reusableModel], live?.models, activity, providerPackage)[0]
          : undefined;
        if (
          reusable &&
          reusableModel &&
          reusableCandidate &&
          (!reusable.observation || reusable.observation.route === reusableCandidate.route.id) &&
          (!reusable.reasoningEffort ||
            reusableModel.variants.some(({ id }) => id === reusable.reasoningEffort))
        ) {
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
        const guidance = [
          ...real,
          ...eligibleDatabricksModels(live, allModels).filter(
            (model) =>
              !real.some((selected) => modelKey(selected) === modelKey(model)) &&
              !eligible.some((selected) => modelKey(selected) === modelKey(model)),
          ),
        ];
        const candidates = routingCandidates(guidance, live?.models, activity, providerPackage);
        let task = pending.get(key);
        try {
          let resolvedPool = real;
          let selected = attempt.decision
            ? resolveDecision(attempt.decision, candidates, selector, turn, affinity, activity)
            : undefined;
          if (!selected) {
            if (!task) {
              task = selectDecision(
                auth,
                selector,
                messages,
                affinity,
                candidates,
                live,
                config.routingTimeoutMs,
                config.maxCandidates,
              );
              pending.set(key, task);
            }
            attempt.decision = await task;
            // Discovery and cooldowns can change while the router is running.
            const freshLive = liveDatabricksRoutingCatalog(ctx.location);
            const freshRegistry = (await ctx.model.list()).data;
            const freshEligible = eligibleDatabricksModels(
              freshLive,
              freshRegistry,
              selector.objective,
            );
            const fresh = freshEligible.filter(
              (model) =>
                !attempt.failed.has(modelKey(model)) &&
                activity.retryAfterMs(modelKey(model)) === 0,
            );
            resolvedPool = fresh;
            selected = resolveDecision(
              attempt.decision,
              routingCandidates(
                [
                  ...fresh,
                  ...eligibleDatabricksModels(freshLive, freshRegistry).filter(
                    (model) =>
                      !freshEligible.some((selected) => modelKey(selected) === modelKey(model)),
                  ),
                ],
                freshLive?.models,
                activity,
                providerPackage,
              ),
              selector,
              turn,
              affinity,
              activity,
            );
          }
          if (!selected) {
            throw new Error("AI Decide selected a stale or unavailable model.");
          }
          const resolved = resolvedPool.find(
            (model) =>
              modelKey(model) === selected.model &&
              activity.retryAfterMs(modelKey(model)) === 0 &&
              (!selected.reasoningEffort ||
                model.variants.some(({ id }) => id === selected.reasoningEffort)),
          );
          if (!resolved) {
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
      await ctx.session.hook("http.request", async (event) => {
        const attempt = attempts.get(event.sessionID);
        if (
          event.kind !== "primary" ||
          !attempt?.waitingForCooldown ||
          attempt.model !== modelKey(event.model)
        ) {
          return;
        }
        const live = liveDatabricksRoutingCatalog(ctx.location);
        const selector = codeSelector(attempt.selector, live?.definitions);
        const eligible = selector
          ? eligibleDatabricksModels(live, (await ctx.model.list()).data, selector.objective)
          : [];
        const cooldowns = eligible
          .map((model) => activity.retryAfterMs(modelKey(model)))
          .filter((ms) => ms > 0);
        const seconds = Math.max(1, Math.ceil(Math.min(...cooldowns) / 1000));
        // Never send a cooling route. The retry hook schedules the earliest recovery.
        const response = new Response(
          JSON.stringify({
            error: {
              message: `All ${eligible.length} compatible Databricks routes are temporarily unavailable.${Number.isFinite(seconds) ? ` Earliest retry is in ${seconds} seconds.` : ""}`,
              type: "rate_limit_error",
            },
          }),
          {
            status: 429,
            headers: {
              "content-type": "application/json",
              ...(Number.isFinite(seconds) ? { "retry-after": String(seconds) } : {}),
            },
          },
        );
        recoveryRequests.add(response);
        event.response = response;
      }),
    );
    registrations.push(
      await ctx.session.hook("http.response", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (
          !isRealDatabricksRef(event.model, live?.definitions) ||
          recoveryRequests.has(event.response)
        ) {
          return;
        }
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
        if (!attempt.waitingForCooldown) {
          activity.markUnavailable(
            attempt.model,
            Math.max(config.failureCooldownMs, event.error.retryAfterMs ?? 0),
          );
          attempt.failed.add(attempt.model);
        }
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
        const eligible = selector
          ? eligibleDatabricksModels(live, (await ctx.model.list()).data, selector.objective)
          : [];
        if (attempt.waitingForCooldown) {
          for (const model of eligible) {
            if (activity.retryAfterMs(modelKey(model)) === 0) {
              attempt.failed.delete(modelKey(model));
            }
          }
        }
        const remaining = eligible.some(
          (model) =>
            !attempt.failed.has(modelKey(model)) && activity.retryAfterMs(modelKey(model)) === 0,
        );
        if (remaining) {
          attempt.waitingForCooldown = false;
          event.decision = { retry: true, delay: 0 };
          return;
        }
        const cooldowns = eligible
          .map((model) => activity.retryAfterMs(modelKey(model)))
          .filter((ms) => ms > 0);
        if (cooldowns.length > 0 && attempt.cooldownWaits < MAX_COOLDOWN_WAITS) {
          attempt.waitingForCooldown = true;
          attempt.cooldownWaits += 1;
          event.decision = { retry: true, delay: Math.min(...cooldowns) };
          return;
        }
        event.decision = { retry: false };
        attempts.delete(event.sessionID);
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

async function selectDecision(
  auth: Awaited<ReturnType<typeof createAuthClient>>,
  selector: CodeSelector,
  messages: Parameters<typeof openCodeSessionRoutingMessages>[0],
  affinity: CodeAffinity | undefined,
  candidates: readonly RoutingCandidate[],
  live: LiveDatabricksRoutingCatalog | undefined,
  timeoutMs: number,
  maxCandidates: number,
): Promise<RoutingDecision> {
  const currentModel = candidates.find(
    ({ endpoint, models }) =>
      endpoint.name === affinity?.observation?.selectedModel ||
      models.some((model) => modelKey(model) === affinity?.model),
  )?.endpoint.name;
  const offered = candidates.filter(
    ({ endpoint }) =>
      selector.objective === "automatic" ||
      endpoint.catalog?.tiers?.some(({ tier }) => tier === selector.objective),
  );
  const selection = await selectWithAiDecide({
    client: auth,
    context: {
      routingMessages: openCodeSessionRoutingMessages(messages),
      ...(currentModel
        ? {
            currentModel,
            ...(affinity?.reasoningEffort
              ? { currentReasoningEffort: affinity.reasoningEffort }
              : {}),
          }
        : {}),
    },
    candidates: offered.map(({ models: _models, ...candidate }) => candidate),
    objective: selector.objective,
    ...(live
      ? {
          modelGroupDefinitions: live.definitions,
          guidanceCandidates: candidates.map(({ models: _models, ...candidate }) => candidate),
        }
      : {}),
    requirements: { requiresTools: true },
    timeoutMs,
    maxCandidates,
    validateSelection: ({ endpoint, route }) =>
      candidates.some(
        (candidate) => candidate.endpoint.name === endpoint.name && candidate.route.id === route.id,
      ),
  });
  return { selection, candidates };
}

/** Collapse equivalent profile copies before the shared shortlist consumes its model budget. */
function routingCandidates(
  models: readonly RegisteredModel[],
  live: ReadonlyMap<string, ServingEndpointSummary> | undefined,
  activity: AiDecideActivityTracker,
  providerPackage: string | undefined,
): RoutingCandidate[] {
  const candidates: RoutingCandidate[] = [];
  for (const model of models) {
    const endpoint = routingEndpoint(model, live?.get(model.id));
    const driver = model.package ?? providerPackage ?? model.providerID;
    const transport = model.settings?.transport;
    const configurationId = createHash("sha256")
      .update(JSON.stringify({ endpoint, configuration: routingConfiguration(model) }))
      .digest("hex");
    const routeTransport = typeof transport === "string" ? `${driver}:${transport}` : driver;
    const route = {
      id: `${routeTransport}#${configurationId}`,
      transport: routeTransport,
      description: `Configured OpenCode transport ${driver}${typeof transport === "string" ? ` (${transport})` : ""}`,
    };
    const existing = candidates.find(
      (candidate) =>
        candidate.endpoint.name === endpoint.name &&
        candidate.route.id === route.id &&
        equivalentConfiguration(candidate.models[0]!, model) &&
        isDeepStrictEqual(candidate.endpoint, endpoint),
    );
    if (existing) {
      candidates[candidates.indexOf(existing)] = {
        ...existing,
        models: [...existing.models, model],
      };
      continue;
    }
    candidates.push({ endpoint, route, models: [model] });
  }
  return candidates.map((candidate) => {
    const recentActivity = activity.snapshot(candidate.models.map(modelKey));
    return {
      ...candidate,
      ...(recentActivity ? { recentActivity } : {}),
    };
  });
}

function routingConfiguration(model: RegisteredModel) {
  const { apiKey: _apiKey, baseURL: _baseURL, ...settings } = model.settings ?? {};
  return {
    capabilities: model.capabilities,
    compatibility: model.compatibility,
    limit: model.limit,
    variants: model.variants,
    body: model.body,
    headers: model.headers,
    settings,
  };
}

function equivalentConfiguration(left: RegisteredModel, right: RegisteredModel): boolean {
  return isDeepStrictEqual(routingConfiguration(left), routingConfiguration(right));
}

function compatibleChoiceConfiguration(
  original: RoutingCandidate,
  candidate: RoutingCandidate,
  effort: AiDecideSelection["reasoningEffort"],
): boolean {
  const configuration = (value: RoutingCandidate) => {
    const { variants, ...base } = routingConfiguration(value.models[0]!);
    const { reasoningEfforts: _efforts, ...endpoint } = value.endpoint;
    return {
      ...base,
      endpoint,
      transport: value.route.transport,
      variant: effort ? variants.find(({ id }) => id === effort) : undefined,
    };
  };
  return isDeepStrictEqual(configuration(original), configuration(candidate));
}

function resolveDecision(
  decision: RoutingDecision,
  candidates: readonly RoutingCandidate[],
  selector: CodeSelector,
  turn: string,
  affinity: CodeAffinity | undefined,
  activity: AiDecideActivityTracker,
): CodeAffinity | undefined {
  for (const choice of [decision.selection, ...(decision.selection.alternatives ?? [])]) {
    const original = decision.candidates.find(
      (candidate) =>
        candidate.endpoint.name === choice.endpoint.name && candidate.route.id === choice.route.id,
    );
    const sameModel = candidates
      .filter((item) => item.endpoint.name === choice.endpoint.name)
      .sort(
        (left, right) =>
          Number(right.route.id === choice.route.id) - Number(left.route.id === choice.route.id),
      );
    for (const item of sameModel) {
      if (
        selector.objective !== "automatic" &&
        !item.endpoint.catalog?.tiers?.some(({ tier }) => tier === selector.objective)
      ) {
        continue;
      }
      if (!original || !compatibleChoiceConfiguration(original, item, choice.reasoningEffort)) {
        continue;
      }
      const profiles = item.models.filter(
        (model) =>
          (item.route.id !== choice.route.id ||
            !original ||
            equivalentConfiguration(original.models[0]!, model)) &&
          activity.retryAfterMs(modelKey(model)) === 0 &&
          (!choice.reasoningEffort ||
            model.variants.some(({ id }) => id === choice.reasoningEffort)),
      );
      profiles.sort(
        (left, right) =>
          Number(modelKey(right) === affinity?.model) -
            Number(modelKey(left) === affinity?.model) ||
          (activity.snapshot(modelKey(left))?.failures ?? 0) -
            (activity.snapshot(modelKey(right))?.failures ?? 0) ||
          (activity.snapshot(modelKey(left))?.calls ?? 0) -
            (activity.snapshot(modelKey(right))?.calls ?? 0),
      );
      const model = profiles[0];
      if (!model) continue;
      const {
        confidence,
        explanation,
        reasoningEffort: _effort,
        ...observation
      } = decision.selection.observation;
      return {
        selector: selector.id,
        turn,
        model: modelKey(model),
        ...(choice.reasoningEffort ? { reasoningEffort: choice.reasoningEffort } : {}),
        observation: {
          ...observation,
          selectedModel: choice.endpoint.name,
          route: item.route.id,
          ...(choice.reasoningEffort ? { reasoningEffort: choice.reasoningEffort } : {}),
          ...(choice === decision.selection && confidence !== undefined ? { confidence } : {}),
          ...(choice === decision.selection && explanation ? { explanation } : {}),
        },
      };
    }
  }
  return undefined;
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
    name: model.modelID ?? discovered?.modelServiceName ?? discovered?.name ?? modelKey(model),
    displayName: discovered?.catalog?.name ?? model.modelID ?? discovered?.name ?? model.name,
    family: model.family ?? discovered?.family,
    task: discovered?.task ?? "llm/v1/chat",
    state: discovered?.state ?? "READY",
    modelSource: discovered?.modelSource ?? "foundation",
    supportsTools: model.capabilities.tools,
    supportsStructuredOutput,
    reasoningEfforts: reasoningEfforts.length ? reasoningEfforts : undefined,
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
