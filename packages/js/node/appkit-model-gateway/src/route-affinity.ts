/**
 * Two-level routing record cache and session identity for AI Decide and Smart Router.
 *
 * The memory level is process-local and bounded. The optional shared level writes
 * through to AppKit's CacheManager under a versioned namespace. Keys are scoped to
 * a hashed workspace identity so one principal never reads another principal's records.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { CacheManager, type WorkspaceClient } from "@databricks/appkit";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { decodeGatewayRequest } from "@dbx-tools/model-protocol";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import type { ClientProtocol, ModelEventSessionClient } from "@dbx-tools/shared-model";
import type { ModelMessage } from "ai";
import { z } from "zod";

import { normalizeModelContext } from "./model-context.ts";

const logger = log.logger("appkit/model-gateway/route-affinity");
const unresolvedClientIds = new WeakMap<object, string>();
let nextUnresolvedClientId = 0;

/** Shared-level persistence for JSON-serializable records; keys are logical, unscoped names. */
export interface RouteStore {
  get(key: string, client: WorkspaceClient): Promise<unknown>;
  set(key: string, value: unknown, ttlSeconds: number, client: WorkspaceClient): Promise<void>;
}

/** Envelope the cache stores: a value plus the epoch milliseconds when it stops being valid. */
const RouteEnvelopeSchema = z
  .object({
    expiresAt: z.number().int().describe("Epoch milliseconds when the record becomes stale."),
    value: z.unknown().describe("Schema-validated record value."),
  })
  .describe("Stored routing record with its absolute expiry.");

type RouteEnvelope = z.infer<typeof RouteEnvelopeSchema>;

/** Options for one named record family. */
export interface RouteRecordCacheOptions<T> {
  /** Shared-level namespace; bump `version` when the record shape changes. */
  readonly namespace: string;
  readonly version: number;
  readonly schema: z.ZodType<T>;
  /** Memory-level ceiling for every record, and the default idle lifetime. */
  readonly ttlMs: number;
  readonly maxEntries?: number;
  /** Whether records may reach the AppKit shared level. Decision records never do. */
  readonly shared: boolean;
  /** Shared-level store override; defaults to AppKit's CacheManager when `shared` is set. */
  readonly store?: RouteStore;
  readonly now?: () => number;
  readonly waitForLoadPersistence?: boolean;
}

/** Options for {@link RouteRecordCache.getOrLoad}. */
export interface RouteLoadOptions<T> {
  readonly ttlMs: (value: T) => number;
  readonly refreshAfterMs?: (value: T) => number;
}

/**
 * Memory-first, identity-scoped record cache with idle renewal by rewrite.
 */
export class RouteRecordCache<T> {
  private readonly memory: ReturnType<typeof createCache>;
  private readonly store: RouteStore;
  private readonly now: () => number;

  constructor(private readonly options: RouteRecordCacheOptions<T>) {
    this.memory = createCache({
      ttl: options.ttlMs,
      ...(options.maxEntries !== undefined ? { maxEntries: options.maxEntries } : {}),
      useClone: false,
    });
    this.store = options.store ?? new AppKitRouteStore(options.namespace, options.version);
    this.now = options.now ?? Date.now;
  }

  /** Return the unexpired value for a principal and key, or undefined. */
  async get(key: string, client: WorkspaceClient): Promise<T | undefined> {
    const scoped = await scopedKey(key, client);
    const cached = await this.memory.get<RouteEnvelope>(scoped);
    const envelope = cached ?? (await this.readShared(key, client));
    if (!envelope || envelope.expiresAt <= this.now()) {
      if (cached) await this.memory.delete(scoped);
      return undefined;
    }
    return this.parse(envelope.value);
  }

  /** Store a value, renewing its idle lifetime to `ttlMs` from now. */
  async set(key: string, client: WorkspaceClient, value: T, ttlMs: number): Promise<void> {
    const envelope: RouteEnvelope = {
      expiresAt: this.now() + ttlMs,
      value: this.options.schema.parse(value),
    };
    const scoped = await scopedKey(key, client);
    await this.memory.set(scoped, envelope, { ttl: ttlMs });
    if (this.options.shared) await this.writeShared(key, client, envelope, ttlMs);
  }

  /**
   * Coalesce concurrent loads per key. A shared-level record that is still valid
   * is returned without loading; a successful load is written to both levels.
   */
  async getOrLoad(
    key: string,
    client: WorkspaceClient,
    load: () => Promise<T>,
    options: RouteLoadOptions<T>,
  ): Promise<T> {
    const scoped = await scopedKey(key, client);
    const envelope = await getOrSet(
      this.memory,
      scoped,
      async () => {
        const stored = this.options.shared ? await this.readShared(key, client) : undefined;
        if (stored && stored.expiresAt > this.now()) return stored;
        const value = this.options.schema.parse(await load());
        const ttlMs = options.ttlMs(value);
        const fresh: RouteEnvelope = { expiresAt: this.now() + ttlMs, value };
        const write = this.options.shared
          ? this.writeShared(key, client, fresh, ttlMs)
          : Promise.resolve();
        if (this.options.waitForLoadPersistence) await write;
        else void write;
        return fresh;
      },
      {
        ttl: this.options.ttlMs,
        ...(options.refreshAfterMs
          ? {
              refreshAfterWrite: (cached: RouteEnvelope) =>
                options.refreshAfterMs!(this.parse(cached.value)),
            }
          : {}),
      },
    );
    return this.parse(envelope!.value);
  }

  dispose(): void {
    void closeCache(this.memory);
  }

  private parse(value: unknown): T {
    return this.options.schema.parse(value);
  }

  private async readShared(
    key: string,
    client: WorkspaceClient,
  ): Promise<RouteEnvelope | undefined> {
    if (!this.options.shared) return undefined;
    try {
      const parsed = RouteEnvelopeSchema.safeParse(await this.store.get(key, client));
      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      logger.debug("routing record shared read failed", { key, error: toError(error) });
      return undefined;
    }
  }

  private async writeShared(
    key: string,
    client: WorkspaceClient,
    envelope: RouteEnvelope,
    ttlMs: number,
  ): Promise<void> {
    try {
      await this.store.set(key, envelope, Math.max(1, Math.ceil(ttlMs / 1_000)), client);
    } catch (error) {
      logger.debug("routing record shared write failed", { key, error: toError(error) });
    }
  }
}

/** AppKit CacheManager adapter; a no-op when the manager is not running. */
export class AppKitRouteStore implements RouteStore {
  constructor(
    private readonly namespace: string,
    private readonly version: number,
  ) {}

  async get(key: string, client: WorkspaceClient): Promise<unknown> {
    const cache = appKitCacheManager();
    if (!cache) return undefined;
    return cache.get(
      cache.generateKey([this.namespace, this.version], await storedKey(key, client)),
    );
  }

  async set(
    key: string,
    value: unknown,
    ttlSeconds: number,
    client: WorkspaceClient,
  ): Promise<void> {
    const cache = appKitCacheManager();
    if (!cache) return;
    await cache.set(
      cache.generateKey([this.namespace, this.version], await storedKey(key, client)),
      value,
      { ttl: ttlSeconds },
    );
  }
}

/** Routing session identity taken from one request. */
export const RoutingSessionSchema = z
  .object({
    key: z.string().min(1).describe("Session key: a client-supplied id, or a prompt hash."),
    addressable: z
      .boolean()
      .describe("Whether the key is a client-supplied id that session routes can address."),
    agent: z.string().min(1).optional().describe("Subagent identity when the client supplies one."),
    turn: z.string().min(1).describe("Hash of the logical user turn."),
  })
  .strict()
  .describe("Routing session identity derived from one request.");

export type RoutingSession = z.infer<typeof RoutingSessionSchema>;

/** A client-supplied session id, where it came from, and the subagent id when present. */
export interface ClientSessionIdentity {
  /** Trimmed client session id. */
  readonly key: string;
  readonly client: ModelEventSessionClient;
  /** Trimmed subagent id. */
  readonly agent?: string;
}

/**
 * Read the client-supplied session id of one request without decoding messages.
 * Headers win over body fields, in the order listed. Returns undefined when the
 * client supplied none, so the session is not addressable.
 */
export function clientSessionIdentity(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
  headers: Headers,
): ClientSessionIdentity | undefined {
  const agent = (headers.get("x-claude-code-agent-id") ?? headers.get("thread-id"))?.trim();
  const sources: ReadonlyArray<readonly [ModelEventSessionClient, string | null | undefined]> = [
    ["dbx-tools", headers.get("x-dbx-tools-session-id")],
    ["claude-code", headers.get("x-claude-code-session-id")],
    ["codex", headers.get("session-id")],
    ["codex", headers.get("session_id")],
    ["codex", codexTurnSessionId(headers.get("x-codex-turn-metadata"))],
    ["mastra", headers.get("x-mastra-thread-id")],
    [
      "body",
      protocol === "openai-responses"
        ? stringValue(body.prompt_cache_key)
        : protocol === "anthropic-messages"
          ? stringValue(isRecord(body.metadata) ? body.metadata.user_id : undefined)
          : undefined,
    ],
  ];
  // The first present header wins even when it is blank, as before; only then the body.
  const header = sources.slice(0, -1).find(([, value]) => value != null);
  const [client, raw] =
    header && header[1]!.trim() ? header : (sources.at(-1) as (typeof sources)[number]);
  const key = raw?.trim();
  if (!key) return undefined;
  return { key, client, ...(agent ? { agent } : {}) };
}

/**
 * Per-conversation prompt-cache key for one request: the client's own
 * `prompt_cache_key`, then a thread id (`thread-id`, `x-mastra-thread-id`), then
 * the client session id. Undefined when the request names no conversation.
 */
export function promptCacheKey(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
  headers: Headers,
): string | undefined {
  return (
    stringValue(body.prompt_cache_key)?.trim() ||
    (headers.get("thread-id") ?? headers.get("x-mastra-thread-id"))?.trim() ||
    clientSessionIdentity(protocol, body, headers)?.key
  );
}

/**
 * Derive the routing session of one request. Client ids win over body fields, and
 * a hash of the system prompt and first user message is the last resort.
 */
export async function routingSession(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
  headers: Headers,
): Promise<RoutingSession> {
  const messages = decodedMessages(protocol, body);
  const context = await normalizeModelContext(messages);
  const turn = sha256(context.logicalTurn);
  const agent = headers.get("x-claude-code-agent-id") ?? headers.get("thread-id") ?? undefined;
  const identity = clientSessionIdentity(protocol, body, headers);
  if (identity) return { key: identity.key, addressable: true, ...(agent ? { agent } : {}), turn };
  return {
    key: `hash:${sha256(JSON.stringify(promptFingerprint(messages)))}`,
    addressable: false,
    ...(agent ? { agent } : {}),
    turn,
  };
}

/** Hash arbitrary text for records; prompt text itself is never stored. */
export function sha256(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

/** Stable identity of the workspace principal behind one client, hashed. */
export async function principalIdentity(client: WorkspaceClient): Promise<string> {
  try {
    return (await storedKey("", client)).slice(0, -1);
  } catch {
    // Test doubles and non-AppKit clients may not expose auth methods; isolate each instance.
    const object = client as object;
    let id = unresolvedClientIds.get(object);
    if (!id) {
      nextUnresolvedClientId += 1;
      id = `unresolved-client-${nextUnresolvedClientId}`;
      unresolvedClientIds.set(object, id);
    }
    return id;
  }
}

async function scopedKey(key: string, client: WorkspaceClient): Promise<string> {
  return `${await principalIdentity(client)}:${key}`;
}

async function storedKey(key: string, client: WorkspaceClient): Promise<string> {
  const headers = new Headers();
  const host = String(await client.getHost());
  await client.authenticate(headers);
  const identity = createHash("sha256")
    .update(host)
    .update("\0")
    .update(headers.get("authorization") ?? "")
    .update("\0")
    .update(headers.get("x-databricks-workspace-id") ?? "")
    .digest("hex");
  return `${identity}:${key}`;
}

function appKitCacheManager(): CacheManager | undefined {
  try {
    return CacheManager.getInstanceSync();
  } catch {
    return undefined;
  }
}

function decodedMessages(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): ModelMessage[] {
  if (protocol === "openai-embeddings") return [];
  try {
    return [...decodeGatewayRequest(protocol, body).messages];
  } catch (error) {
    logger.debug("routing session body decode failed", { error: toError(error) });
    return [];
  }
}

function promptFingerprint(messages: readonly ModelMessage[]): [string, string] {
  const system = messages
    .filter((message) => message.role === "system")
    .map((message) => JSON.stringify(message.content))
    .join("\n");
  const firstUser = messages.find((message) => message.role === "user");
  return [system, firstUser ? JSON.stringify(firstUser.content) : ""];
}

function codexTurnSessionId(value: string | null): string | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed)) return undefined;
    return (
      stringValue(parsed.session_id) ??
      stringValue(parsed["session-id"]) ??
      stringValue(parsed.sessionId)
    );
  } catch {
    return undefined;
  }
}

function stringValue(value: unknown): string | undefined {
  return typeof value === "string" && value.trim() ? value : undefined;
}
