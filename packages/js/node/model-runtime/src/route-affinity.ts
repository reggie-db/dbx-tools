/**
 * Two-level routing record cache and session identity for AI Decide routes.
 *
 * The memory level is process-local and bounded. The optional shared level writes
 * through an injected store under a versioned namespace. Keys are scoped to
 * a hashed workspace identity so one principal never reads another principal's records.
 *
 * @module
 */

import { createHash } from "node:crypto";
import { workspace, type WorkspaceFetchClient } from "@dbx-tools/auth-fetch";
import { closeCache, createCache, getOrSet } from "@dbx-tools/cache";
import { decodeGatewayMessages } from "@dbx-tools/model-transport";
import { isRecord, log, toError } from "@dbx-tools/shared-core";
import type { ClientProtocol, ModelEventSessionClient } from "@dbx-tools/shared-model";
import type { ModelMessage } from "ai";
import { z } from "zod";

import { normalizeModelContext } from "./model-context.ts";

const logger = log.logger("model-runtime/route-affinity");
/** Trusted identity supplied by the host, never by client request headers. */
export interface GatewayIdentity {
  readonly client: WorkspaceFetchClient;
  /** Stable tenant/principal identity retained through credential renewal. */
  readonly identity: string;
}

/** Optional persistence for JSON records under gateway-scoped keys. */
export interface RouteStore {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown, ttlSeconds: number): Promise<void>;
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
  /** Whether records may reach an injected shared store. Decision records never do. */
  readonly shared: boolean;
  /** Shared-level store override; defaults to in-memory when `shared` is set. */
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
  private readonly store?: RouteStore;
  private readonly now: () => number;

  constructor(private readonly options: RouteRecordCacheOptions<T>) {
    this.memory = createCache({
      ttl: options.ttlMs,
      ...(options.maxEntries !== undefined ? { maxEntries: options.maxEntries } : {}),
      useClone: false,
    });
    this.store = options.store;
    this.now = options.now ?? Date.now;
  }

  /** Return the unexpired value for a principal and key, or undefined. */
  async get(key: string, client: GatewayIdentity): Promise<T | undefined> {
    const scoped = await scopedKey(key, client);
    const cached = await this.memory.get<RouteEnvelope>(scoped);
    const envelope = cached ?? (await this.readShared(scoped));
    if (!envelope || envelope.expiresAt <= this.now()) {
      if (cached) await this.memory.delete(scoped);
      return undefined;
    }
    return this.parse(envelope.value);
  }

  /** Store a value, renewing its idle lifetime to `ttlMs` from now. */
  async set(key: string, client: GatewayIdentity, value: T, ttlMs: number): Promise<void> {
    const envelope: RouteEnvelope = {
      expiresAt: this.now() + ttlMs,
      value: this.options.schema.parse(value),
    };
    const scoped = await scopedKey(key, client);
    await this.memory.set(scoped, envelope, { ttl: ttlMs });
    if (this.options.shared) await this.writeShared(scoped, envelope, ttlMs);
  }

  /**
   * Coalesce concurrent loads per key. A shared-level record that is still valid
   * is returned without loading; a successful load is written to both levels.
   */
  async getOrLoad(
    key: string,
    client: GatewayIdentity,
    load: () => Promise<T>,
    options: RouteLoadOptions<T>,
  ): Promise<T> {
    const scoped = await scopedKey(key, client);
    const envelope = await getOrSet(
      this.memory,
      scoped,
      async () => {
        const stored = this.options.shared ? await this.readShared(scoped) : undefined;
        if (stored && stored.expiresAt > this.now()) return stored;
        const value = this.options.schema.parse(await load());
        const ttlMs = options.ttlMs(value);
        const fresh: RouteEnvelope = { expiresAt: this.now() + ttlMs, value };
        const write = this.options.shared
          ? this.writeShared(scoped, fresh, ttlMs)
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

  private async readShared(scoped: string): Promise<RouteEnvelope | undefined> {
    if (!this.options.shared || !this.store) return undefined;
    try {
      const parsed = RouteEnvelopeSchema.safeParse(await this.store.get(this.sharedKey(scoped)));
      return parsed.success ? parsed.data : undefined;
    } catch (error) {
      logger.debug("routing record shared read failed", { error: toError(error) });
      return undefined;
    }
  }

  private sharedKey(scoped: string): string {
    return `${this.options.namespace}:${this.options.version}:${scoped}`;
  }

  private async writeShared(scoped: string, envelope: RouteEnvelope, ttlMs: number): Promise<void> {
    if (!this.store) return;
    try {
      await this.store.set(this.sharedKey(scoped), envelope, Math.max(1, Math.ceil(ttlMs / 1_000)));
    } catch (error) {
      logger.debug("routing record shared write failed", { error: toError(error) });
    }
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
  /** Trimmed subagent id; absent for the lead, whose thread id may equal the session id. */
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
  const agent = subagentId(headers, key);
  return { key, client, ...(agent ? { agent } : {}) };
}

/** Subagent id of one request. An id equal to the session key names the lead itself. */
function subagentId(headers: Headers, sessionKey?: string): string | undefined {
  const agent = (headers.get("x-claude-code-agent-id") ?? headers.get("thread-id"))?.trim();
  return agent && agent !== sessionKey ? agent : undefined;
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
  messages: readonly ModelMessage[] = decodedMessages(protocol, body),
): Promise<RoutingSession> {
  const context = await normalizeModelContext(messages);
  const turn = sha256(context.logicalTurn);
  const identity = clientSessionIdentity(protocol, body, headers);
  if (identity) {
    const { key, agent } = identity;
    return { key, addressable: true, ...(agent ? { agent } : {}), turn };
  }
  const agent = subagentId(headers);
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
export async function principalIdentity(principal: GatewayIdentity): Promise<string> {
  if (!principal.identity.trim()) throw new TypeError("Gateway identity must be non-empty");
  const host = new URL(await workspace.workspaceHost(principal.client)).origin;
  return createHash("sha256").update(host).update("\0").update(principal.identity).digest("hex");
}

async function scopedKey(key: string, principal: GatewayIdentity): Promise<string> {
  return `${await principalIdentity(principal)}:${key}`;
}

function decodedMessages(
  protocol: ClientProtocol,
  body: Readonly<Record<string, unknown>>,
): readonly ModelMessage[] {
  if (protocol === "openai-embeddings") return [];
  try {
    return decodeGatewayMessages(protocol, body);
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
