/**
 * Request-scoped Databricks managed-memory routing.
 *
 * @module
 */

import type { WorkspaceClient } from "@databricks/appkit";
import { resolveCaller } from "@dbx-tools/appkit";
import { createCache, getOrSet } from "@dbx-tools/cache";

import {
  RecallMemoryInputSchema,
  type RecallMemoryInput,
  type RecallMemoryResult,
  type RememberMemoryInput,
  type RememberMemoryResult,
} from "../_contracts.ts";
import type { ResolvedDatabricksMemoryOptions } from "../config.ts";
import { ManagedAgentMemoryClient } from "./client.ts";

const ACCESS_CACHE_TTL_MS = 5 * 60_000;
/** Bounds the shared probe, which no single caller's signal may cancel. */
const ACCESS_PROBE_TIMEOUT_MS = 10_000;
const accessCache = createCache({
  maxEntries: 1_000,
  ttl: ACCESS_CACHE_TTL_MS,
  useClone: false,
});

/** Databricks backend that selects the active request credential for each call. */
export class DatabricksMemoryRuntime {
  constructor(
    private readonly workspaceClient: WorkspaceClient,
    readonly options: ResolvedDatabricksMemoryOptions,
  ) {}

  async available(actorId: string, signal?: AbortSignal): Promise<boolean> {
    const request = this.requestClient(actorId);
    const workspace = await request.workspaceClient.getHost();
    const probe = getOrSet(
      accessCache,
      JSON.stringify([workspace.toString(), request.cacheKey]),
      () => request.client.available(AbortSignal.timeout(ACCESS_PROBE_TIMEOUT_MS)),
      // Only a 403 or 404 means "no access". Other failures must not select the fallback.
      { throwErrors: true },
    );
    return (await untilAborted(probe, signal)) ?? false;
  }

  async remember(
    actorId: string,
    input: RememberMemoryInput,
    signal?: AbortSignal,
  ): Promise<RememberMemoryResult> {
    const entry = await this.requestClient(actorId).client.saveMemory({
      actorId,
      ...input,
      ...(signal ? { signal } : {}),
    });
    return {
      backend: "databricks",
      memory: {
        path: entry.path,
        content: entry.content ?? input.content,
        ...(entry.description ? { description: entry.description } : {}),
      },
    };
  }

  async recall(
    actorId: string,
    input: RecallMemoryInput,
    signal?: AbortSignal,
  ): Promise<RecallMemoryResult> {
    const parsed = RecallMemoryInputSchema.parse(input);
    const results = await this.requestClient(actorId).client.searchMemory({
      actorId,
      query: parsed.query,
      limit: parsed.limit,
      ...(signal ? { signal } : {}),
    });
    return {
      backend: "databricks",
      memories: results.map(({ entry, score }) => ({
        path: entry.path,
        content: entry.content ?? "",
        ...(entry.description ? { description: entry.description } : {}),
        ...(score === undefined ? {} : { score }),
      })),
    };
  }

  private requestClient(actorId: string): {
    client: ManagedAgentMemoryClient;
    workspaceClient: WorkspaceClient;
    cacheKey: string;
  } {
    // Tools and routes open the caller's scope first. The app client applies to
    // work outside any AppKit scope and to turns that run as the service principal.
    const caller = resolveCaller(undefined, {
      policy: "obo-preferred",
      serviceClient: () => this.workspaceClient,
    });
    const workspaceClient = caller.client;
    const credentialId = caller.userId ?? actorId;
    return {
      client: new ManagedAgentMemoryClient(workspaceClient, this.options),
      workspaceClient,
      cacheKey: JSON.stringify([this.options.memoryStore, credentialId, actorId]),
    };
  }
}

/** Settle with `work`, or reject as soon as this caller's `signal` aborts. */
function untilAborted<T>(work: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return work;
  return new Promise<T>((resolve, reject) => {
    const onAbort = (): void => reject(signal.reason);
    if (signal.aborted) onAbort();
    else signal.addEventListener("abort", onAbort, { once: true });
    work.then(resolve, reject).finally(() => signal.removeEventListener("abort", onAbort));
  });
}
