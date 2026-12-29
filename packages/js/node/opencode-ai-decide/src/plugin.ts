/** Native OpenCode AI Decide selectors over registered Databricks providers. */

import { createHash, randomUUID } from "node:crypto";
import { isDeepStrictEqual } from "node:util";
import { createAuthClient } from "@dbx-tools/auth";
import {
  AiDecideActivityTracker,
  AiDecideError,
  modelCapabilityLevel,
  retryAfterHeaderMs,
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
  supportedDatabricksEndpoint,
  type CodeSelector,
  type LiveDatabricksRoutingCatalog,
} from "@dbx-tools/opencode-model-provider/api";
import { errorNodes, isNetworkError } from "@dbx-tools/shared-core";
import type { AiDecideUncertaintyPolicy, ServingEndpointSummary } from "@dbx-tools/shared-model";
import { Model, Plugin, Provider } from "@opencode/plugin";
import { z } from "zod";

import { compactionThreshold, sessionTokens } from "./_compaction.ts";
import { resolveOpenCodeAiDecideConfig } from "./config.ts";
import { openCodeSessionRoutingMessages } from "./messages.ts";
import { openCodeReferencedTaskData } from "./references.ts";
import {
  CodeAffinitySchema,
  CODE_SELECTION_METADATA_KEY,
  CodeSelectionSchema,
  hasOutputSince,
  isAvailabilityFailure,
  isAvailabilityStatus,
  isTopLevelToolSchemaFailure,
  outputCheckpoint,
  reuseAffinity,
  routingTurn,
  type CodeAffinity,
} from "./routing.ts";
import {
  AI_DECIDE_UPGRADE_COMMAND,
  AI_DECIDE_UPGRADE_TOOL,
  CodeUpgradeInputSchema,
  CodeUpgradeSchema,
  upgradeAllows,
  upgradeBoundaryReady,
  upgradeTarget,
  type CodeUpgrade,
} from "./upgrade.ts";
const PROVIDER_ID = CODE_PROVIDER_ID;
const AFFINITY_PREFIX = "affinity/";
const UPGRADE_PREFIX = "upgrade/";
const RecoverySchema = z
  .object({
    reason: z
      .enum(["schema-incompatible", "exhausted"])
      .describe("Why automatic recovery stopped."),
    retries: z
      .number()
      .int()
      .nonnegative()
      .describe("Native retries scheduled for this primary step."),
    retryAt: z.number().optional().describe("Earliest safe retry as Unix milliseconds, if known."),
  })
  .strict()
  .describe("Last exhausted OpenCode routing attempt, without request contents.");
const MAX_COOLDOWN_WAITS = 1;
const MAX_SAME_MODEL_WAITS = 2;
type RegisteredModel = Awaited<ReturnType<Plugin.Context["model"]["list"]>>["data"][number];

type ModelEligibility = Pick<
  RegisteredModel,
  "id" | "providerID" | "enabled" | "status" | "limit"
> & {
  readonly capabilities: Pick<Model.Info["capabilities"], "tools" | "input" | "output">;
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
  readonly incompatible: Set<string>;
  readonly controller: AbortController;
  readonly agent: string;
  readonly step?: string;
  readonly inputs: ReadonlySet<string>;
  retries: number;
  recoveryUntil?: number;
  decisions: number;
  pending?: Promise<RoutingDecision>;
  resolver?: symbol;
  route?: RoutingCandidate;
  decision?: RoutingDecision;
  model?: string;
  checkpoint?: ReturnType<typeof outputCheckpoint>;
  wait?: "pool" | "affinity";
  synthetic?: boolean;
  auxiliary?: string;
  dispatched?: boolean;
  /** Newest-first HTTP failures awaiting a retry hook, which does not carry a request kind. */
  readonly failures: Array<{ primary: boolean; model: string; status: number }>;
  cooldownWaits: number;
  sameModelWaits: number;
  upgrade?: CodeUpgrade;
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
    const routerClients = [
      () => Promise.resolve(auth),
      ...[...new Set(config.profiles ?? [])].slice(1).map((profile) => {
        let client: ReturnType<typeof createAuthClient> | undefined;
        return () =>
          (client ??= createAuthClient({
            profile,
            ...(config.host ? { host: config.host } : {}),
            ...(config.accessToken ? { accessToken: config.accessToken } : {}),
            ...(config.configFile ? { configFile: config.configFile } : {}),
          }).catch((error: unknown) => {
            client = undefined;
            throw error;
          }));
      }),
    ];
    let routerProfile = 0;
    const decide: DecisionSelector = async (input) => {
      const start = routerProfile;
      const requestId = randomUUID();
      const events = liveDatabricksRoutingCatalog(ctx.location)?.events;
      const timeout = input.timeoutMs ?? config.routingTimeoutMs;
      if (timeout <= 0) throw new DOMException("AI Decide deadline exhausted", "TimeoutError");
      const deadline = Date.now() + timeout;
      const signal = AbortSignal.any([input.signal!, AbortSignal.timeout(timeout)]);
      const remaining = () => {
        signal.throwIfAborted();
        const ms = deadline - Date.now();
        if (ms <= 0) throw new DOMException("AI Decide deadline exhausted", "TimeoutError");
        return ms;
      };
      for (let offset = 0; offset < routerClients.length; offset += 1) {
        const index = (start + offset) % routerClients.length;
        remaining();
        const report = events?.decision(
          requestId,
          input.objective === "automatic" ? "auto" : (input.objective ?? "auto"),
          offset + 1,
          index,
        );
        try {
          const selection = await withinDeadline(signal, async () => {
            const client = await routerClients[index]!();
            return selectWithAiDecide({ ...input, client, signal, timeoutMs: remaining() });
          });
          remaining();
          report?.();
          routerProfile = index;
          return selection;
        } catch (error) {
          report?.(
            error instanceof AiDecideError && error.upstream ? error.status : undefined,
            error,
          );
          signal.throwIfAborted();
          if (offset === routerClients.length - 1 || !canRetryDecision(error)) throw error;
        }
      }
      throw new Error("No AI Decide authentication profile is available.");
    };
    const activity = new AiDecideActivityTracker();
    const registrations: Array<{ dispose(): Promise<void> }> = [];
    const attempts = new Map<string, PrimaryAttempt>();
    const resolving = new Map<string, symbol>();
    const clearAttempt = (sessionID: string) => {
      resolving.delete(sessionID);
      attempts.get(sessionID)?.controller.abort();
      attempts.delete(sessionID);
    };
    const recoveryRequests = new WeakSet<Response>();
    let providerPackage: string | undefined;
    const upgradeQueue = new Map<string, Promise<void>>();
    const requestUpgrade = async (
      sessionID: string,
      reason: string,
      source: CodeUpgrade["source"],
      messageID?: string,
    ) => {
      const originatingAttempt = attempts.get(sessionID);
      if (!originatingAttempt) {
        throw new Error("A model upgrade requires an active AI Decide-routed turn.");
      }
      const originatingTurn = originatingAttempt.turn;
      const previous = upgradeQueue.get(sessionID) ?? Promise.resolve();
      const work = previous
        .catch(() => undefined)
        .then(async () => {
          const { reason: validatedReason } = CodeUpgradeInputSchema.parse({ reason });
          const messages = await ctx.session.context({ sessionID });
          const affinity = await readAffinity(ctx, sessionID);
          const turn = routingTurn(messages, affinity?.turn);
          if (turn !== originatingTurn || attempts.get(sessionID) !== originatingAttempt) {
            throw new Error("The user turn changed before the upgrade could be reserved.");
          }
          if (!affinity || affinity.turn !== turn) {
            throw new Error("A model upgrade requires an active AI Decide-routed turn.");
          }
          const existing = CodeUpgradeSchema.safeParse(
            await ctx.storage.get(`${UPGRADE_PREFIX}${sessionID}`),
          );
          if (existing.success && existing.data.turn === turn) {
            throw new Error("A model upgrade was already requested for this turn.");
          }
          if (messageID) {
            const boundaryIndex = messages.findIndex(
              (message) => message.type === "assistant" && message.id === messageID,
            );
            const userIndex = messages.map((message) => message.type).lastIndexOf("user");
            if (boundaryIndex < 0 || boundaryIndex < userIndex) {
              throw new Error("The upgrade tool call does not belong to the active user turn.");
            }
          }
          const live = liveDatabricksRoutingCatalog(ctx.location);
          const models = (await ctx.model.list()).data;
          const current = models.find((model) => modelKey(model) === affinity.model);
          if (!current) throw new Error("The current routed model is no longer registered.");
          const endpoint = routingEndpoint(current, live?.models.get(current.id));
          const target = nextLevel(
            live,
            models,
            endpoint,
            activity,
            originatingAttempt,
            providerPackage,
          );
          if (target === undefined) {
            throw new Error(
              "No stronger measured route is available: the current model is in the highest capability tier or lacks comparable evidence.",
            );
          }
          const upgrade = CodeUpgradeSchema.parse({
            turn,
            selector: affinity.selector,
            source,
            reason: validatedReason,
            fromModel: endpoint.name,
            minimumLevel: target,
            boundaryMessageID:
              messageID ?? messages.filter((message) => message.type === "assistant").at(-1)?.id,
            status: "pending",
          });
          if (
            routingTurn(await ctx.session.context({ sessionID }), turn) !== turn ||
            attempts.get(sessionID) !== originatingAttempt
          ) {
            throw new Error("The user turn changed before the upgrade could be reserved.");
          }
          await ctx.storage.set(`${UPGRADE_PREFIX}${sessionID}`, upgrade);
        });
      upgradeQueue.set(sessionID, work);
      try {
        await work;
      } finally {
        if (upgradeQueue.get(sessionID) === work) upgradeQueue.delete(sessionID);
      }
    };

    registrations.push(
      await ctx.session.hook("experimental.model.resolve", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        const selector =
          event.model.providerID === PROVIDER_ID
            ? codeSelector(event.model.id, live?.definitions)
            : undefined;
        if (event.kind === "primary") live?.events?.select(event.sessionID, selector?.id);
        if (!selector) {
          if (event.kind === "primary") clearAttempt(event.sessionID);
          return;
        }
        const resolution = Symbol();
        if (event.kind === "primary") resolving.set(event.sessionID, resolution);
        const messages = await ctx.session.context({ sessionID: event.sessionID });
        const affinity = await readAffinity(ctx, event.sessionID);
        const turn = routingTurn(messages, affinity?.turn);
        const allModels = (await ctx.model.list()).data;
        const storedUpgrade = CodeUpgradeSchema.safeParse(
          await ctx.storage.get(`${UPGRADE_PREFIX}${event.sessionID}`),
        );
        if (event.kind === "primary" && resolving.get(event.sessionID) !== resolution) {
          throw new DOMException("Superseded model resolution", "AbortError");
        }
        // Compaction resolution still exposes the completed requesting step. Retain
        // that evidence before OpenCode replaces it with a checkpoint.
        if (
          storedUpgrade.success &&
          storedUpgrade.data.turn === turn &&
          storedUpgrade.data.selector === selector.id &&
          storedUpgrade.data.status === "pending" &&
          !storedUpgrade.data.boundaryCompleted &&
          upgradeBoundaryReady(storedUpgrade.data, messages)
        ) {
          storedUpgrade.data.boundaryCompleted = true;
          await ctx.storage.set(`${UPGRADE_PREFIX}${event.sessionID}`, storedUpgrade.data);
        }
        // Keep the last applied floor while a later request is still pending.
        const previousUpgrade =
          config.routingMode === "session" &&
          affinity?.selector === selector.id &&
          affinity.upgrade?.status === "applied"
            ? affinity.upgrade
            : undefined;
        // In session mode an applied upgrade remains the floor for later turns.
        const upgrade =
          event.kind === "primary" &&
          storedUpgrade.success &&
          (storedUpgrade.data.turn === turn ||
            (config.routingMode === "session" && storedUpgrade.data.status === "applied")) &&
          storedUpgrade.data.selector === selector.id &&
          (storedUpgrade.data.status === "applied" ||
            upgradeBoundaryReady(storedUpgrade.data, messages))
            ? storedUpgrade.data
            : previousUpgrade;

        const allowedModels = (models: readonly RegisteredModel[]) =>
          upgrade
            ? models.filter((model) =>
                upgradeAllows(upgrade, routingEndpoint(model, live?.models.get(model.id))),
              )
            : [...models];
        const inputs = new Set(
          messages.flatMap((message) =>
            message.type === "user"
              ? (message.files ?? [])
                  .map((file) =>
                    file.mime === "application/pdf" ? "pdf" : file.mime.split("/")[0]!,
                  )
                  .filter((kind) => ["image", "audio", "video", "pdf"].includes(kind))
              : [],
          ),
        );
        let eligible = allowedModels(
          eligibleDatabricksModels(live, allModels, selector.objective, inputs),
        );
        if (event.kind !== "primary") {
          const healthy = eligible.filter((model) => activity.retryAfterMs(modelKey(model)) === 0);
          const auxiliary =
            (event.kind === "compaction" &&
              healthy.find((model) => modelKey(model) === affinity?.model)) ||
            healthy[0];
          if (!auxiliary) {
            throw new Error(`No eligible Databricks model is available for ${event.kind}.`);
          }
          const primary = attempts.get(event.sessionID);
          if (primary && primary.agent === event.agent) primary.auxiliary = modelKey(auxiliary);
          event.model = modelRef(event.model, auxiliary.providerID, auxiliary.id);
          return;
        }
        if (resolving.get(event.sessionID) !== resolution) {
          throw new DOMException("Superseded model resolution", "AbortError");
        }
        resolving.delete(event.sessionID);
        let attempt = attempts.get(event.sessionID);
        const step = messages
          .filter(
            (message) =>
              (message.type === "assistant" &&
                !message.error &&
                (message.finish === "tool-calls" || message.finish === "stop")) ||
              (message.type === "compaction" && message.status === "completed"),
          )
          .at(-1)?.id;
        if (
          attempt?.turn !== turn ||
          attempt.selector !== selector.id ||
          attempt.step !== step ||
          attempt.agent !== event.agent
        ) {
          clearAttempt(event.sessionID);
          attempt = {
            selector: selector.id,
            turn,
            failed: new Set(),
            incompatible: new Set(),
            controller: new AbortController(),
            agent: event.agent,
            step,
            inputs,
            retries: 0,
            decisions: 0,
            failures: [],
            cooldownWaits: 0,
            sameModelWaits: 0,
          };
          attempts.set(event.sessionID, attempt);
        }
        attempt.resolver = resolution;
        const signal = attempt.controller.signal;
        const ensureCurrent = async () => {
          const latest = await ctx.session.context({ sessionID: event.sessionID });
          signal.throwIfAborted();
          if (attempt.resolver !== resolution || routingTurn(latest, turn) !== turn) {
            throw new DOMException("Superseded model decision", "AbortError");
          }
        };
        const compatible = (model: RegisteredModel) =>
          !attempt.incompatible.has(schemaKey(model, providerPackage));
        eligible = eligible.filter(compatible);
        attempt.upgrade = upgrade;
        attempt.auxiliary = undefined;
        attempt.dispatched = false;
        attempt.synthetic = false;
        if (attempt.recoveryUntil !== undefined && Date.now() > attempt.recoveryUntil) {
          clearAttempt(event.sessionID);
          throw new Error("OpenCode retry deadline expired before resolution.");
        }
        if (attempt.wait) {
          const wait = attempt.wait;
          attempt.wait = undefined;
          for (const model of eligible) {
            if (wait === "affinity" && modelKey(model) !== attempt.model) continue;
            if (activity.retryAfterMs(modelKey(model)) === 0) {
              attempt.failed.delete(modelKey(model));
            }
          }
        }
        const available = eligible.filter(
          (model) =>
            !attempt.failed.has(modelKey(model)) && activity.retryAfterMs(modelKey(model)) === 0,
        );
        // When the session has to leave its current model, rank replacements that would compact
        // it immediately behind every model that fits.
        const current =
          attempt.model ?? (affinity?.selector === selector.id ? affinity.model : undefined);
        const size =
          current &&
          upgrade?.status !== "pending" &&
          !available.some((model) => modelKey(model) === current)
            ? sessionTokens(messages, PROVIDER_ID)
            : 0;
        const preferFitting = (models: RegisteredModel[]) => {
          if (!size) return models;
          const fitting = models.filter((model) => compactionThreshold(model.limit) > size);
          return fitting.length ? fitting : models;
        };
        const real = preferFitting(available);
        const deferred = available.filter((model) => !real.includes(model));
        if (real.length === 0) {
          if (eligible.length === 0) {
            clearAttempt(event.sessionID);
            throw new Error(
              `No compatible Databricks models are available for the ${selector.name} selector. Check workspace model access and selector requirements.`,
            );
          }
          const httpModels = eligible.filter((model) => model.settings?.transport !== "websocket");
          const recovering =
            httpModels.find((model) => modelKey(model) === affinity?.model) ??
            preferFitting(httpModels)[0];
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
          attempt.synthetic = true;
          event.model = modelRef(event.model, recovering.providerID, recovering.id);
          return;
        }
        attempt.checkpoint = outputCheckpoint(messages);
        if (upgrade?.status === "pending") attempt.decision = undefined;
        const reusable =
          upgrade?.status === "pending"
            ? undefined
            : reuseAffinity(affinity, selector.id, turn, config.routingMode);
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
          attempt.route = reusableCandidate;
          if (!attempt.decision && reusable.observation) {
            attempt.decisions = 1;
            attempt.decision = {
              candidates: [reusableCandidate],
              selection: {
                endpoint: reusableCandidate.endpoint,
                route: reusableCandidate.route,
                reasoningEffort: reusable.reasoningEffort,
                observation: reusable.observation,
              },
            };
          }
          if (reusable.turn !== turn) {
            await ensureCurrent();
            await ctx.storage.set(`${AFFINITY_PREFIX}${event.sessionID}`, { ...reusable, turn });
          }
          const target = parseModelKey(reusable.model);
          event.model = modelRef(
            event.model,
            target.providerID,
            target.id,
            reusable.reasoningEffort,
          );
          return;
        }
        const guidance = [
          ...real,
          ...eligibleDatabricksModels(live, allModels, "automatic", inputs).filter(
            (model) =>
              compatible(model) &&
              !real.some((selected) => modelKey(selected) === modelKey(model)) &&
              !eligible.some((selected) => modelKey(selected) === modelKey(model)),
          ),
        ];
        const candidates = routingCandidates(guidance, live?.models, activity, providerPackage);
        let task = attempt.pending;
        try {
          let resolvedPool = real;
          let resolvedLive = live;
          let selected = attempt.decision
            ? resolveDecision(
                attempt.decision,
                candidates,
                selector,
                turn,
                affinity,
                activity,
                upgrade,
              )
            : undefined;
          if (!selected) {
            if (!task) {
              if (attempt.decisions >= 2) {
                throw new Error("AI Decide recovery selection budget exhausted.");
              }
              attempt.decisions++;
              task = selectDecision(
                decide,
                signal,
                selector,
                messages,
                affinity,
                candidates,
                live,
                Math.min(config.routingTimeoutMs, (attempt.recoveryUntil ?? Infinity) - Date.now()),
                config.maxCandidates,
                ctx.location.directory,
                {
                  probabilityMargin: config.probabilityMargin,
                  confidenceThreshold: config.confidenceThreshold,
                },
                upgrade,
              );
              attempt.pending = task;
            }
            attempt.decision = rankLast(
              await task,
              routingCandidates(deferred, live?.models, activity, providerPackage),
            );
            signal.throwIfAborted();
            // Discovery and cooldowns can change while the router is running.
            const freshLive = liveDatabricksRoutingCatalog(ctx.location);
            const freshRegistry = (await ctx.model.list()).data;
            const freshEligible = attemptModels(freshLive, freshRegistry, attempt, providerPackage);
            const fresh = preferFitting(
              freshEligible.filter(
                (model) =>
                  compatible(model) &&
                  !attempt.failed.has(modelKey(model)) &&
                  activity.retryAfterMs(modelKey(model)) === 0,
              ),
            );
            resolvedPool = fresh;
            resolvedLive = freshLive;
            selected = resolveDecision(
              attempt.decision,
              routingCandidates(fresh, freshLive?.models, activity, providerPackage),
              selector,
              turn,
              affinity,
              activity,
              upgrade,
            );
          }
          if (!selected) {
            throw new Error("AI Decide selected a stale or unavailable model.");
          }
          const selectedAffinity = selected;
          const resolved = resolvedPool.find(
            (model) =>
              modelKey(model) === selectedAffinity.model &&
              activity.retryAfterMs(modelKey(model)) === 0 &&
              (!selectedAffinity.reasoningEffort ||
                model.variants.some(({ id }) => id === selectedAffinity.reasoningEffort)),
          );
          if (!resolved) {
            throw new Error("AI Decide selected a model outside the current OpenCode registry.");
          }
          await ensureCurrent();
          if (upgrade) {
            const resolvedEndpoint = routingEndpoint(
              resolved,
              resolvedLive?.models.get(resolved.id),
            );
            const appliedUpgrade: CodeUpgrade = {
              ...upgrade,
              status: "applied",
              minimumLevel: modelCapabilityLevel(resolvedEndpoint)!,
            };
            attempt.upgrade = appliedUpgrade;
            selected = { ...selected, upgrade: appliedUpgrade };
            // A safe fallback under the previous floor must not overwrite a newer,
            // still-pending explicit upgrade reservation.
            if (!storedUpgrade.success || storedUpgrade.data === upgrade) {
              await ctx.storage.set(`${UPGRADE_PREFIX}${event.sessionID}`, appliedUpgrade);
            }
          }
          if (upgrade) await ensureCurrent();
          attempt.model = selected.model;
          attempt.route = routingCandidates(
            [resolved],
            resolvedLive?.models,
            activity,
            providerPackage,
          )[0];
          await ctx.storage.set(`${AFFINITY_PREFIX}${event.sessionID}`, {
            selector: selected.selector,
            turn: selected.turn,
            model: selected.model,
            ...(selected.reasoningEffort ? { reasoningEffort: selected.reasoningEffort } : {}),
            ...(selected.observation ? { observation: selected.observation } : {}),
            ...(selected.upgrade ? { upgrade: selected.upgrade } : {}),
          });
          const target = parseModelKey(selected.model);
          event.model = modelRef(
            event.model,
            target.providerID,
            target.id,
            selected.reasoningEffort,
          );
          await ensureCurrent();
          await publishSelectionMetadata(ctx, event.sessionID, selector, selected, resolved);
        } finally {
          if (attempt.pending === task) attempt.pending = undefined;
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("model.request", async (event) => {
        const live = liveDatabricksRoutingCatalog(ctx.location);
        const attempt = attempts.get(event.sessionID);
        // Compaction before dispatch uses the resolved model without a separate resolve hook.
        if (attempt && event.kind !== "primary" && !attempt.dispatched) {
          attempt.auxiliary = modelKey(event.model);
        }
        if (attempt && event.kind === "primary" && attempt.model === modelKey(event.model)) {
          attempt.auxiliary = undefined;
          attempt.dispatched = true;
          const model = attemptModels(
            live,
            (await ctx.model.list()).data,
            attempt,
            providerPackage,
          ).find((item) => modelKey(item) === attempt.model);
          attempt.controller.signal.throwIfAborted();
          if (attempt.recoveryUntil !== undefined && Date.now() > attempt.recoveryUntil) {
            clearAttempt(event.sessionID);
            throw new Error("OpenCode retry deadline expired before dispatch.");
          }
          if (
            !model ||
            (attempt.route &&
              !attempt.synthetic &&
              routingCandidates([model], live?.models, activity, providerPackage)[0]?.route.id !==
                attempt.route.route.id)
          ) {
            throw new Error("Resolved Databricks route is no longer compatible.");
          }
        }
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
        if (event.kind !== "primary") return;
        const attempt = attempts.get(event.sessionID);
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (
          !attempt ||
          (!attempt.synthetic && activity.retryAfterMs(modelKey(event.model)) === 0) ||
          attempt.model !== modelKey(event.model)
        ) {
          live?.events?.allow(event.sessionID, true);
          return;
        }
        live?.events?.allow(event.sessionID, false);
        const eligible = attemptModels(
          live,
          (await ctx.model.list()).data,
          attempt,
          providerPackage,
        );
        attempt.controller.signal.throwIfAborted();
        const cooldowns = eligible
          .map((model) => activity.retryAfterMs(modelKey(model)))
          .filter((ms) => ms > 0);
        attempt.synthetic = true;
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
        const attempt = attempts.get(event.sessionID);
        // Other agents, such as title generation, never reach this attempt's retry handling.
        if (
          attempt &&
          attempt.agent === event.agent &&
          isAvailabilityStatus(event.response.status)
        ) {
          attempt.failures.unshift({
            primary: event.kind === "primary",
            model: modelKey(event.model),
            status: event.response.status,
          });
        }
        if (
          !isRealDatabricksRef(event.model, live?.definitions) ||
          recoveryRequests.has(event.response)
        ) {
          return;
        }
        const key = modelKey(event.model);
        activity.record(key, event.response.status);
        if (isAvailabilityStatus(event.response.status)) {
          // Honor an explicit header immediately, even if the native retry error omits it.
          // Let retry classify primary errors before applying the default cooldown.
          const hint = retryAfterHeaderMs(event.response.headers.get("retry-after"));
          if (hint) {
            activity.markUnavailable(key, hint);
          } else if (event.kind !== "primary" || attempts.get(event.sessionID)?.model !== key) {
            activity.markUnavailable(key, config.failureCooldownMs);
          }
        }
      }),
    );
    registrations.push(
      await ctx.session.hook("retry", async (event) => {
        const attempt = attempts.get(event.sessionID);
        const live = liveDatabricksRoutingCatalog(ctx.location);
        if (
          !attempt ||
          attempt.agent !== event.agent ||
          !isRealDatabricksRef(event.model, live?.definitions) ||
          attempt.model !== modelKey(event.model)
        ) {
          return;
        }
        const failure = attempt.failures.findIndex(
          ({ model, status }) => model === attempt.model && status === event.error.status,
        );
        const [failed] = failure < 0 ? [] : attempt.failures.splice(failure, 1);
        // Compaction cannot change models, so keep OpenCode's native delay for its failures.
        if (failed ? !failed.primary : attempt.auxiliary === attempt.model) return;
        const incompatible = isTopLevelToolSchemaFailure(event.error);
        if (!incompatible && !isAvailabilityFailure(event.error)) {
          if (event.error.type === "aborted") clearAttempt(event.sessionID);
          return;
        }
        attempt.recoveryUntil ??= Date.now() + config.retryBudgetMs;
        const schedule = (delay: number) => {
          if (
            config.retryBudgetMs === 0 ||
            attempt.retries >= config.maxRetries ||
            event.attempt > config.maxRetries ||
            Date.now() + delay > attempt.recoveryUntil!
          ) {
            return false;
          }
          attempt.retries++;
          event.decision = { retry: true, delay };
          return true;
        };
        const messages = await ctx.session.context({ sessionID: event.sessionID });
        if (
          attempts.get(event.sessionID) !== attempt ||
          routingTurn(messages, attempt.turn) !== attempt.turn ||
          hasOutputSince(messages, attempt.checkpoint)
        ) {
          event.decision = { retry: false };
          if (attempts.get(event.sessionID) === attempt) clearAttempt(event.sessionID);
          return;
        }
        const hintMs = Math.max(
          event.error.retryAfterMs ?? 0,
          activity.retryAfterMs(attempt.model),
        );
        if (incompatible && attempt.route) {
          attempt.incompatible.add(schemaKey(attempt.route.models[0]!, providerPackage));
        }
        if (
          !incompatible &&
          !attempt.synthetic &&
          hintMs > 0 &&
          hintMs <= config.retryWaitMs &&
          attempt.sameModelWaits < MAX_SAME_MODEL_WAITS &&
          schedule(hintMs)
        ) {
          // Keep the prompt cache: briefly wait out a short upstream limit on the same route.
          activity.markUnavailable(attempt.model, hintMs);
          attempt.sameModelWaits += 1;
          attempt.wait = "affinity";
          return;
        }
        if (!incompatible && !attempt.synthetic) {
          activity.markUnavailable(attempt.model, Math.max(config.failureCooldownMs, hintMs));
          attempt.failed.add(attempt.model);
        }
        const eligible = attemptModels(
          live,
          (await ctx.model.list()).data,
          attempt,
          providerPackage,
        );
        attempt.controller.signal.throwIfAborted();
        if (attempt.synthetic) {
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
        if (remaining && schedule(0)) {
          attempt.wait = undefined;
          return;
        }
        const cooldowns = eligible
          .map((model) => activity.retryAfterMs(modelKey(model)))
          .filter((ms) => ms > 0);
        if (
          !remaining &&
          !incompatible &&
          cooldowns.length > 0 &&
          attempt.cooldownWaits < MAX_COOLDOWN_WAITS &&
          schedule(Math.min(...cooldowns))
        ) {
          attempt.wait = "pool";
          attempt.cooldownWaits += 1;
          return;
        }
        event.decision = { retry: false };
        clearAttempt(event.sessionID);
        await ctx.session
          .update({
            sessionID: event.sessionID,
            metadata: {
              "dbx-tools.ai-decide.recovery": RecoverySchema.parse({
                reason: incompatible ? "schema-incompatible" : "exhausted",
                retries: attempt.retries,
                ...(cooldowns.length && !remaining
                  ? { retryAt: Date.now() + Math.min(...cooldowns) }
                  : {}),
              }),
            },
          })
          .catch(() => undefined);
      }),
    );
    registrations.push(
      await ctx.session.hook("experimental.idle", async (event) => {
        clearAttempt(event.sessionID);
      }),
    );
    registrations.push(
      await ctx.session.hook("context", async (event) => {
        // The same selector, effective floor and live availability govern offer and execution.
        const live = liveDatabricksRoutingCatalog(ctx.location);
        const models = (await ctx.model.list()).data;
        const current = models.find((model) => modelKey(model) === modelKey(event.model));
        const attempt = attempts.get(event.sessionID);
        const reservation = CodeUpgradeSchema.safeParse(
          await ctx.storage.get(`${UPGRADE_PREFIX}${event.sessionID}`),
        );
        const offered =
          attempt !== undefined &&
          attempt.model === modelKey(event.model) &&
          (!reservation.success || reservation.data.turn !== attempt.turn) &&
          current !== undefined &&
          nextLevel(
            live,
            models,
            routingEndpoint(current, live?.models.get(current.id)),
            activity,
            attempt,
            providerPackage,
          ) !== undefined;
        if (!offered) delete event.tools[AI_DECIDE_UPGRADE_TOOL];
      }),
      await ctx.tool.transform((editor) => {
        editor.add({
          name: AI_DECIDE_UPGRADE_TOOL,
          description:
            "Request a stronger model when investigation reveals work beyond the current model's capability, especially substantive planning, unresolved reasoning failures, or cross-package changes. Session routing is sticky: use this tool to escalate instead of waiting for automatic reselection. Requires a different eligible model with a strictly higher measured capability level. Applies once per turn at the next safe step without replaying partial output, and persists for later turns in session mode.",
          input: CodeUpgradeInputSchema,
          options: { codemode: false },
          execute: async ({ reason }, context) => {
            await requestUpgrade(context.sessionID, reason, "tool", context.messageID);
            return {
              content:
                "Model upgrade reserved for the next successful step boundary. Continue without restarting or replaying completed work.",
            };
          },
        });
      }),
      await ctx.command.transform((editor) => {
        editor.add({
          name: AI_DECIDE_UPGRADE_COMMAND,
          description:
            "Upgrade the active AI Decide turn to a different model in the next higher measured capability tier at the next safe step.",
          execute: async ({ sessionID, prompt }) => {
            await requestUpgrade(
              sessionID,
              prompt.text.trim() || "User requested a stronger model for the remaining work.",
              "command",
            );
          },
        });
      }),
    );
    const events = new AbortController();
    const watchInterruptions = async () => {
      for await (const event of ctx.event.subscribe({
        types: ["session.execution.interrupted", "session.deleted"],
        signal: events.signal,
      })) {
        clearAttempt(event.data.sessionID);
      }
    };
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
    void watchInterruptions().catch(() => {
      /* The host closes event streams at shutdown. */
    });
    return async () => {
      events.abort();
      resolving.clear();
      for (const id of attempts.keys()) clearAttempt(id);
      readiness.dispose();
      await Promise.allSettled(registrations.map(({ dispose }) => dispose()));
    };
  },
});

export default openCodeAiDecidePlugin;

type DecisionSelector = (
  input: Omit<Parameters<typeof selectWithAiDecide>[0], "client">,
) => ReturnType<typeof selectWithAiDecide>;

async function selectDecision(
  decide: DecisionSelector,
  signal: AbortSignal,
  selector: CodeSelector,
  messages: Parameters<typeof openCodeSessionRoutingMessages>[0],
  affinity: CodeAffinity | undefined,
  candidates: readonly RoutingCandidate[],
  live: LiveDatabricksRoutingCatalog | undefined,
  timeoutMs: number,
  maxCandidates: number,
  directory: string,
  uncertaintyPolicy: AiDecideUncertaintyPolicy,
  upgrade?: CodeUpgrade,
): Promise<RoutingDecision> {
  const currentModel = candidates.find(
    ({ endpoint, models }) =>
      endpoint.name === affinity?.observation?.selectedModel ||
      models.some((model) => modelKey(model) === affinity?.model),
  )?.endpoint.name;
  const offered = candidates.filter(
    ({ endpoint }) =>
      (selector.objective === "automatic" ||
        endpoint.catalog?.tiers?.some(({ tier }) => tier === selector.objective)) &&
      (!upgrade || upgradeAllows(upgrade, endpoint)),
  );
  const selection = await decide({
    signal,
    context: {
      routingMessages: openCodeSessionRoutingMessages(messages),
      referencedData: await openCodeReferencedTaskData(messages, directory),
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
          modelTierDefinitions: live.definitions,
          guidanceCandidates: candidates.map(({ models: _models, ...candidate }) => candidate),
        }
      : {}),
    requirements: { requiresTools: true },
    timeoutMs,
    maxCandidates,
    uncertaintyPolicy,
    validateSelection: ({ endpoint, route }) =>
      candidates.some(
        (candidate) => candidate.endpoint.name === endpoint.name && candidate.route.id === route.id,
      ),
  });
  return { selection, candidates };
}

/** Keep models deferred for their size reachable without spending another decision. */
function rankLast(
  decision: RoutingDecision,
  deferred: readonly RoutingCandidate[],
): RoutingDecision {
  if (!deferred.length) return decision;
  return {
    candidates: [...decision.candidates, ...deferred],
    selection: {
      ...decision.selection,
      alternatives: [
        ...(decision.selection.alternatives ?? []),
        ...deferred.map(({ endpoint, route }) => ({ endpoint, route, probability: 0 })),
      ],
    },
  };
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
      .update(
        JSON.stringify({
          endpoint: routeFacts(endpoint),
          configuration: routingConfiguration(model),
        }),
      )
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
        equivalentConfiguration(candidate.models[0]!, model),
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
    const endpoint = routeFacts(value.endpoint);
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
  upgrade?: CodeUpgrade,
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
      if (upgrade && !upgradeAllows(upgrade, item.endpoint)) continue;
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
    ...(selection.upgrade ? { upgrade: selection.upgrade } : {}),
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
    model.capabilities.tools &&
    model.capabilities.input.includes("text") &&
    model.capabilities.output.includes("text") &&
    model.limit.context > 0 &&
    model.limit.output > 0
  );
}

function eligibleDatabricksModels<T extends ModelEligibility>(
  live: LiveDatabricksRoutingCatalog | undefined,
  models: readonly T[],
  objective: CodeSelector["objective"] = "automatic",
  inputs?: ReadonlySet<string>,
): T[] {
  return models.filter((model) => {
    if (!isRealDatabricksModel(model, live?.definitions)) return false;
    const endpoint = live?.models.get(model.id);
    if (live && (!endpoint || !supportedDatabricksEndpoint(endpoint))) return false;
    for (const kind of inputs ?? []) {
      if (
        !model.capabilities.input.some((input) => input === kind) ||
        (endpoint && !endpoint.catalog?.modalities.input.some((input) => input === kind))
      ) {
        return false;
      }
    }
    return (
      objective === "automatic" || endpoint?.catalog?.tiers?.some(({ tier }) => tier === objective)
    );
  });
}

function attemptModels(
  live: LiveDatabricksRoutingCatalog | undefined,
  models: readonly RegisteredModel[],
  attempt: PrimaryAttempt,
  providerPackage: string | undefined,
) {
  const selector = codeSelector(attempt.selector, live?.definitions);
  if (!selector) return [];
  return eligibleDatabricksModels(live, models, selector.objective, attempt.inputs).filter(
    (model) =>
      !attempt.incompatible.has(schemaKey(model, providerPackage)) &&
      (!attempt.upgrade ||
        upgradeAllows(attempt.upgrade, routingEndpoint(model, live?.models.get(model.id)))),
  );
}

function nextLevel(
  live: LiveDatabricksRoutingCatalog | undefined,
  models: readonly RegisteredModel[],
  current: ServingEndpointSummary,
  activity: AiDecideActivityTracker,
  attempt: PrimaryAttempt,
  providerPackage: string | undefined,
) {
  const eligible = attemptModels(live, models, attempt, providerPackage)
    .filter((model) => activity.retryAfterMs(modelKey(model)) === 0)
    .map((model) => routingEndpoint(model, live?.models.get(model.id)));
  return upgradeTarget(eligible, current);
}

function routeFacts(endpoint: ServingEndpointSummary) {
  return {
    name: endpoint.name,
    task: endpoint.task,
    structured: endpoint.supportsStructuredOutput,
    capabilities: endpoint.catalog?.capabilities,
    limits: endpoint.catalog?.limits,
    modalities: endpoint.catalog?.modalities,
  };
}

function schemaKey(model: RegisteredModel, providerPackage: string | undefined) {
  return JSON.stringify([
    model.modelID ?? model.id,
    model.package ?? providerPackage ?? model.providerID,
    model.settings?.transport,
  ]);
}

/** Only the selector request can move to another profile here, before inference starts. */
function canRetryDecision(error: unknown): boolean {
  for (const cause of errorNodes(error)) {
    if (cause instanceof AiDecideError) {
      return (
        cause.upstream && (cause.status === 408 || cause.status === 429 || cause.status >= 500)
      );
    }
    if (!(cause instanceof Error)) continue;
    if (cause.name === "AbortError" || cause.name === "AuthError") return false;
    if (isNetworkError(cause) || (cause instanceof DOMException && cause.name === "TimeoutError")) {
      return true;
    }
  }
  return false;
}

/** Include lazy authentication even when its implementation cannot accept cancellation. */
async function withinDeadline<T>(signal: AbortSignal, run: () => Promise<T>): Promise<T> {
  signal.throwIfAborted();
  let abort: () => void;
  const cancelled = new Promise<never>((_, reject) => {
    abort = () => reject(signal.reason);
    signal.addEventListener("abort", abort, { once: true });
  });
  try {
    return await Promise.race([run(), cancelled]);
  } finally {
    signal.removeEventListener("abort", abort!);
  }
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
