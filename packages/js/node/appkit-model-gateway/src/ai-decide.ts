/**
 * AppKit context and availability adapter for the shared AI Decide selector.
 *
 * @module
 */

import { getExecutionContext, type WorkspaceClient } from "@databricks/appkit";
import type { TierDefinition } from "@dbx-tools/dbx-model-catalog/browser";
import {
  DEFAULT_AI_DECIDE_TIMEOUT_MS,
  selectWithAiDecide,
  type AiDecideCandidate,
  type AiDecideInvoker,
  type AiDecideRequirements,
  type AiDecideSelection,
} from "@dbx-tools/model";
import { decodeGatewayRequest } from "@dbx-tools/model-protocol";
import { log, toError } from "@dbx-tools/shared-core";
import type { AiDecideObjective } from "@dbx-tools/shared-model";
import type { ClientProtocol } from "@dbx-tools/shared-model-gateway";
import type { ModelMessage } from "ai";

import { CapabilityProbeCache, type ProbeStore } from "./_probe-cache.ts";

const PROBE_KEY = "ai-decide-v2";
const POSITIVE_PROBE_TTL_MS = 5 * 60_000;
const PROBE_CACHE_TTL_MS = POSITIVE_PROBE_TTL_MS * 2;
const logger = log.logger("appkit/model-gateway/ai-decide");

/** Selection controls accepted by the AppKit AI Decide adapter. */
export interface AiDecideSelectionOptions {
  readonly objective?: AiDecideObjective;
  readonly modelGroupDefinitions?: readonly TierDefinition[];
  readonly requirements?: AiDecideRequirements;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly validateSelection?: (selection: AiDecideSelection) => boolean | Promise<boolean>;
}

/** Explicit normalized or protocol-owned input for one AI Decide selection. */
export type AiDecideRouterInput =
  | {
      readonly source: "gateway";
      readonly protocol: Exclude<ClientProtocol, "openai-embeddings">;
      readonly body: Readonly<Record<string, unknown>>;
    }
  | {
      readonly source: "messages";
      readonly messages: readonly ModelMessage[];
      readonly expectedOutputTokens?: number;
    };

/**
 * Normalize AppKit request bodies, retain identity-scoped probe caching, and
 * delegate the entire decision policy to `@dbx-tools/model`.
 */
export class AiDecideRouterService {
  private readonly probeCache: CapabilityProbeCache;

  constructor(
    private readonly invoke?: AiDecideInvoker,
    probeStore?: ProbeStore,
  ) {
    this.probeCache = new CapabilityProbeCache(
      {
        cacheTtlMs: PROBE_CACHE_TTL_MS,
        maxEntries: 1,
        positiveTtlMs: POSITIVE_PROBE_TTL_MS,
        refreshIntervalMs: POSITIVE_PROBE_TTL_MS,
        waitForLoadPersistence: true,
      },
      probeStore,
    );
  }

  async select(
    input: AiDecideRouterInput,
    candidates: readonly AiDecideCandidate[],
    client: WorkspaceClient | undefined = undefined,
    options: AiDecideSelectionOptions = {},
  ): Promise<AiDecideSelection> {
    const workspaceClient = client ?? getExecutionContext().client;
    const decoded =
      input.source === "gateway"
        ? decodeGatewayRequest(input.protocol, input.body)
        : {
            messages: input.messages,
            maxOutputTokens: input.expectedOutputTokens,
          };
    const estimatedInputTokens = estimateInputTokens(decoded.messages);
    try {
      const result = await selectWithAiDecide(
        {
          client: workspaceClient,
          context: {
            messages: decoded.messages,
            estimatedInputTokens,
            inputUpperBoundTokens: estimatedInputTokens,
            ...(decoded.maxOutputTokens !== undefined
              ? { expectedOutputTokens: decoded.maxOutputTokens }
              : {}),
          },
          candidates,
          ...(options.objective ? { objective: options.objective } : {}),
          ...(options.modelGroupDefinitions
            ? { modelGroupDefinitions: options.modelGroupDefinitions }
            : {}),
          ...(options.requirements ? { requirements: options.requirements } : {}),
          ...(options.signal ? { signal: options.signal } : {}),
          timeoutMs: options.timeoutMs ?? DEFAULT_AI_DECIDE_TIMEOUT_MS,
          ...(options.validateSelection ? { validateSelection: options.validateSelection } : {}),
        },
        this.invoke ? { invoke: this.invoke } : {},
      );
      this.probeCache.set(PROBE_KEY, workspaceClient, true);
      return result;
    } catch (error) {
      this.probeCache.set(PROBE_KEY, workspaceClient, false);
      throw error;
    }
  }

  /** Probe and memoize whether the active workspace identity can call AI Decide. */
  async isEnabled(
    candidates: readonly AiDecideCandidate[],
    client: WorkspaceClient | undefined = undefined,
  ): Promise<boolean> {
    if (new Set(candidates.map(({ endpoint }) => endpoint.name)).size < 2) return false;
    let workspaceClient: WorkspaceClient;
    try {
      workspaceClient = client ?? getExecutionContext().client;
    } catch {
      return false;
    }
    return this.probeCache.get(PROBE_KEY, workspaceClient, () =>
      this.select(
        {
          source: "messages",
          messages: [
            {
              role: "user",
              content:
                "Choose the lowest-latency sufficient model for a one-sentence factual answer.",
            },
          ],
        },
        candidates,
        workspaceClient,
        { objective: "automatic", timeoutMs: DEFAULT_AI_DECIDE_TIMEOUT_MS },
      )
        .then(() => true)
        .catch((error) => {
          logger.debug("AI Decide capability probe unavailable", { error: toError(error) });
          return false;
        }),
    );
  }

  /** Stop process-local probe caches after active refreshes settle. */
  dispose(): void {
    this.probeCache.dispose();
  }
}

/** Attach one caller-owned route to every endpoint for availability probing. */
export function aiDecideCandidates(
  endpoints: readonly AiDecideCandidate["endpoint"][],
  routeId: string,
  routeDescription: string,
): AiDecideCandidate[] {
  return endpoints.map((endpoint) => ({
    endpoint,
    route: { id: routeId, description: routeDescription },
  }));
}

function estimateInputTokens(messages: readonly ModelMessage[]): number {
  const bytes = new TextEncoder().encode(JSON.stringify(messages)).length;
  return Math.max(1, Math.ceil(bytes / 4));
}
