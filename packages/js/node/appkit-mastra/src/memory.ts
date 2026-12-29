/**
 * Lakebase-backed Mastra memory wiring.
 *
 * Provides a {@link MemoryBuilder} that mints one `Memory` per agent
 * with two independent knobs:
 *
 * - **Storage** (threads / messages via `PostgresStore`): defaults to
 *   **per-agent** namespacing via {@link agentStorageSchemaName} so
 *   conversation history stays isolated between agents in the same
 *   database. `PostgresStore` auto-creates the schema with
 *   `CREATE SCHEMA IF NOT EXISTS` on init. A failed migration (common on
 *   Lakebase when the connecting role is not the table owner) is logged
 *   and repaired via {@link withSoftStorageInit}: missing tables are created
 *   from Mastra's own exported domain schemas before the ownership-only
 *   migration failure is accepted.
 * - **Memory** (semantic recall via `PgVector`): defaults to a single
 *   **shared** instance across every agent. Cross-agent recall on one
 *   index is almost always what users want; opt into per-agent recall
 *   by passing a {@link MastraMemoryConfigOverride} on the agent.
 *
 * Additionally, {@link MemoryBuilder.instanceStorage} returns a
 * **Mastra-instance-level** `PostgresStore` (schema `mastra_instance`)
 * used for workflow snapshots - the persistence layer
 * `agent.resumeStream()` reads from when waking a suspended
 * `requireApproval` tool call. Per-agent stores are not enough for
 * this: workflow runs are scoped to the Mastra instance, not an
 * individual agent's `Memory`.
 *
 * Plugin-level `config.storage` / `config.memory` act as the baseline
 * (auto-defaulted to `true` in `plugin.ts` when the `lakebase` plugin
 * is registered); per-agent settings cascade on top of that.
 *
 * @module
 */

import { handleOwnershipMigrationError } from "@dbx-tools/appkit";
import { handlePoolDisconnects } from "@dbx-tools/postgres";
import { log, id } from "@dbx-tools/shared-core";
import type { AgentMemoryOption } from "@mastra/core/agent";
import {
  MASTRA_RESOURCE_ID_KEY,
  MASTRA_THREAD_ID_KEY,
  type RequestContext,
} from "@mastra/core/request-context";
import type { MastraEmbeddingModel } from "@mastra/core/vector";
import { Memory } from "@mastra/memory";
import { PgVector, PostgresStore } from "@mastra/pg";
import { Pool, type PoolConfig } from "pg";

import type { AnyMastraAgentDefinition, MastraMemoryConfigOverride } from "./agents.ts";
import type { MastraPluginConfig } from "./config.ts";
import { agentStorageSchemaName } from "./storage-schema.ts";

const logger = log.logger("mastra/memory");

const lazyFastEmbed = {
  specificationVersion: "v3",
  provider: "fastembed",
  modelId: "bge-small-en-v1.5",
  maxEmbeddingsPerCall: 256,
  supportsParallelCalls: true,
  async doEmbed(options) {
    return (await import("@mastra/fastembed")).fastembed.doEmbed(options);
  },
} satisfies MastraEmbeddingModel<string>;

/** Resolve the trusted Mastra memory scope stamped by AppKit middleware. */
export function requestMemoryScope(
  requestContext: Pick<RequestContext, "get"> | undefined,
): { thread: string; resource: string } | undefined {
  const threadId = requestContext?.get(MASTRA_THREAD_ID_KEY);
  const resourceId = requestContext?.get(MASTRA_RESOURCE_ID_KEY);
  if (typeof threadId !== "string" || typeof resourceId !== "string") return undefined;
  return { thread: threadId, resource: resourceId };
}

/** Overlay trusted request memory identifiers onto Mastra execution options. */
export function withRequestMemoryScope<T extends object>(
  options: T,
  requestContext: Pick<RequestContext, "get"> | undefined,
): T & { memory?: AgentMemoryOption } {
  const scope = requestMemoryScope(requestContext);
  if (!scope) return options;
  const memory = (options as { memory?: AgentMemoryOption }).memory;
  return {
    ...options,
    memory: {
      ...memory,
      ...scope,
    },
  };
}

/**
 * Soften {@link PostgresStore.init} when a migration fails because the
 * current Lakebase role does not own an existing table.
 *
 * Mastra's `augmentWithInit` retries init forever when it throws, so the
 * only way to keep serving against an already-usable schema is to treat
 * an ownership-only migration failure as success. Before doing that, create
 * every missing table from the installed Mastra domains' canonical exported
 * DDL. This matters when a Mastra upgrade adds a required table after the
 * ownership-blocked `ALTER`; without the repair, init would be marked complete
 * even though durable storage was unusable.
 *
 * Concurrent first callers share one soft attempt. Non-ownership failures stay
 * fatal so missing schemas/tables are retried or surfaced instead of hidden.
 */
export function withSoftStorageInit(store: PostgresStore): PostgresStore {
  const soft = store as unknown as {
    init: () => Promise<void>;
    id: string;
    schema?: string;
    isInitialized: boolean;
  };
  const originalInit = soft.init.bind(soft);
  let softInitPromise: Promise<void> | undefined;

  soft.init = async () => {
    if (soft.isInitialized) return;
    softInitPromise ??= (async () => {
      try {
        await originalInit();
      } catch (err) {
        if (
          !handleOwnershipMigrationError(err, {
            scope: "mastra-storage",
            logger,
            event: "mastra storage migration failed",
            context: { storeId: soft.id, schema: soft.schema },
          })
        ) {
          throw err;
        }
        await createMissingStorageTables(store);
      }
    })();
    try {
      await softInitPromise;
      soft.isInitialized = true;
    } catch (err) {
      softInitPromise = undefined;
      throw err;
    }
  };
  return store;
}

/** Create tables added by the installed Mastra release without re-owning existing tables. */
async function createMissingStorageTables(store: PostgresStore): Promise<void> {
  const exportable = store as unknown as {
    schema?: string;
    stores: Record<string, { constructor: { getExportDDL?: (schema?: string) => string[] } }>;
  };
  for (const domain of Object.values(exportable.stores)) {
    const statements = domain.constructor.getExportDDL?.(exportable.schema) ?? [];
    for (const statement of statements) {
      if (!/^\s*CREATE TABLE IF NOT EXISTS\b/i.test(statement)) continue;
      await store.db.none(statement);
    }
  }
}

/** Effective per-knob setting after the plugin/agent cascade. */
type StorageSetting = AnyMastraAgentDefinition["storage"];
type MemorySetting = AnyMastraAgentDefinition["memory"];

/**
 * True when any plugin-level or per-agent setting could need the
 * Lakebase pool. Used by `plugin.ts` to gate creation of the
 * service-principal pool and the {@link MemoryBuilder} that consumes
 * it; when false neither is built.
 */
export function needsLakebase(config: MastraPluginConfig): boolean {
  if (settingNeedsSharedPool(config.storage)) return true;
  if (settingNeedsSharedPool(config.memory)) return true;
  const defs = collectAgentDefinitions(config);
  return defs.some((d) => settingNeedsSharedPool(d.storage) || settingNeedsSharedPool(d.memory));
}

/**
 * Construct a per-agent {@link Memory} factory bound to the optional
 * service-principal Lakebase pool.
 * Caches the shared `PgVector` singleton (built on first need) so each
 * agent build is O(1) after the first.
 */
export function createMemoryBuilder(
  config: MastraPluginConfig,
  servicePrincipalPool?: Pool,
): MemoryBuilder {
  return new MemoryBuilder(config, servicePrincipalPool);
}

/**
 * Create the plugin-owned Lakebase pool used by durable workflow storage.
 *
 * @internal
 *
 * AppKit shuts plugin hooks down concurrently, so borrowing the native
 * Lakebase plugin's pool lets its shutdown race Mastra's final snapshot writes.
 * A caller-provided pool is not closed by PostgresStore; idle connections do
 * not keep the process alive and remain available to runs Mastra is still
 * draining after its bounded shutdown window.
 */
export function createMastraLakebasePool(config: PoolConfig): Pool {
  return handlePoolDisconnects(new Pool({ ...config, allowExitOnIdle: true }), (error) =>
    logger.warn("Lakebase connection dropped; the pool reconnects on next use", { error }),
  );
}

/**
 * Builds one `Memory` per agent against a shared service-principal
 * Lakebase pool. Per-instance state keeps the shared `PgVector` alive
 * across calls so registering N agents stays cheap.
 */
export class MemoryBuilder {
  private sharedVector: PgVector | undefined;

  constructor(
    private readonly config: MastraPluginConfig,
    private readonly servicePrincipalPool?: Pool,
  ) {}

  /**
   * Build the Mastra-instance-level storage used for workflow
   * snapshots. Returns `undefined` when plugin-level `storage` is
   * disabled, in which case `agent.resumeStream()` (and therefore
   * the `requireApproval` flow) will not be available.
   *
   * The store lives in a dedicated `mastra_instance` schema so it
   * never collides with per-agent {@link agentStorageSchemaName} namespaces.
   * Workflow snapshots are not per-agent state; they belong to the
   * `Mastra` instance that owns the workflow execution.
   */
  instanceStorage(): PostgresStore | undefined {
    const setting = this.config.storage;
    if (!setting) return undefined;
    if (typeof setting === "object") {
      return withSoftStorageInit(
        new PostgresStore(
          withId(setting, "mastra-store__instance") as ConstructorParameters<
            typeof PostgresStore
          >[0],
        ),
      );
    }
    if (!this.servicePrincipalPool) return undefined;
    return withSoftStorageInit(
      new PostgresStore({
        id: "mastra-store__instance",
        schemaName: "mastra_instance",
        pool: this.servicePrincipalPool,
      }),
    );
  }

  /**
   * Build a `Memory` for `agentId` after the plugin/agent cascade.
   * Returns `undefined` when the agent has neither storage nor a
   * vector store enabled - Mastra accepts a missing `memory` field
   * and treats the agent as stateless.
   */
  forAgent(agentId: string, def: AnyMastraAgentDefinition): Memory | undefined {
    const storageSetting = def.storage ?? this.config.storage;
    const memorySetting = def.memory ?? this.config.memory;

    const storage = this.buildStorage(agentId, storageSetting);
    const vector = this.buildVector(memorySetting);
    if (!storage && !vector) {
      logger.debug("agent:stateless", { agentId });
      return undefined;
    }

    logger.debug("agent:configured", {
      agentId,
      storage: storage !== undefined,
      vector: vector !== undefined,
      vectorMode:
        vector === undefined ? "off" : typeof memorySetting === "object" ? "dedicated" : "shared",
    });

    return new Memory({
      ...(storage ? { storage } : {}),
      ...(vector ? { vector, embedder: lazyFastEmbed } : {}),
      options: {
        lastMessages: 10,
        ...(vector
          ? { semanticRecall: { topK: 3, messageRange: 2, scope: "resource" as const } }
          : {}),
      },
    });
  }

  private buildStorage(agentId: string, setting: StorageSetting): PostgresStore | undefined {
    if (!setting) return undefined;
    if (typeof setting === "boolean") {
      if (!this.servicePrincipalPool) return undefined;
      return withSoftStorageInit(
        new PostgresStore({
          id: `mastra-store__${agentId}`,
          schemaName: agentStorageSchemaName(agentId),
          pool: this.servicePrincipalPool,
        }),
      );
    }
    // Cast: `withId` guarantees `id` is set, but the distributive
    // Omit + `id?: string` shape doesn't structurally narrow to the
    // discriminated union members. Runtime shape is identical.
    return withSoftStorageInit(
      new PostgresStore(
        withId(setting, `mastra-store__${agentId}`) as ConstructorParameters<
          typeof PostgresStore
        >[0],
      ),
    );
  }

  /**
   * Resolve the agent's vector store. Cascade:
   *
   * - falsy: no vector.
   * - `boolean` / `undefined-inheriting-true`: return the shared
   *   singleton (built lazily on first call). All agents that
   *   default-enable memory write into and recall from one index.
   * - object: build a dedicated `PgVector` for this agent.
   */
  private buildVector(setting: MemorySetting): PgVector | undefined {
    if (!setting) return undefined;
    if (typeof setting === "boolean") return this.getSharedVector();
    return buildPgVector(setting);
  }

  private getSharedVector(): PgVector {
    if (!this.sharedVector) {
      if (!this.servicePrincipalPool) {
        throw new Error("Lakebase is required for PgVector memory");
      }
      this.sharedVector = buildSharedPgVector(this.servicePrincipalPool);
    }
    return this.sharedVector;
  }
}

/**
 * Build the shared `PgVector` that backs the default
 * `def.memory === true` case across every agent.
 *
 * `PgVector`'s constructor accepts only connection-style configs
 * (`HostConfig` / `ConnectionStringConfig` / `ClientConfig`); there is
 * no `{ pool }` shorthand the way `PostgresStore` has one. Worse, the
 * constructor synchronously kicks off a `cacheWarmupPromise` IIFE that
 * calls `this.pool.connect()` before returning, so we can't cleanly
 * hand it an inert config and patch the pool afterwards.
 *
 * The trick: pass illegal-but-validation-passing placeholders so the
 * warmup's `net.connect()` rejects synchronously with `RangeError`
 * (Node validates `0 <= port < 65536`). The IIFE's `catch {}` swallows
 * it, no DNS lookup or TCP attempt happens, and we then swap
 * `pgVector.pool` to the lakebase pool. Every subsequent `PgVector`
 * method reads `this.pool` at call time, so all real I/O goes through
 * the lakebase pool from then on. The placeholder pool is `.end()`'d
 * so its socket book-keeping is released.
 */
function buildSharedPgVector(pool: Pool): PgVector {
  const vector = new PgVector({
    id: `pg${id()}`,
    // Keep the recall index out of `public`: on a Lakebase database the app
    // service principal has no CREATE on `public` (PG15+ locks it down), so a
    // default-schema PgVector fails on CREATE INDEX with "permission denied for
    // schema public". PgVector runs CREATE SCHEMA IF NOT EXISTS for a named
    // schema, so the SP creates and owns `mastra_instance` (the same
    // instance-level schema the workflow-snapshot store uses) and the index
    // lands there. Table names don't collide with the storage tables.
    schemaName: "mastra_instance",
    host: "-1",
    port: -1,
    database: "_",
    user: "_",
    password: "_",
  });
  const placeholder = vector.pool;
  vector.pool = pool;
  void placeholder.end().catch(() => undefined);
  return vector;
}

/** Per-agent dedicated `PgVector` (rare; opt-in via object override). */
function buildPgVector(setting: MastraMemoryConfigOverride): PgVector {
  return new PgVector(
    withId(setting, `pg-vector__${id()}`) as ConstructorParameters<typeof PgVector>[0],
  );
}

/** True when this setting requires the shared Lakebase pool. */
function settingNeedsSharedPool(setting: StorageSetting | MemorySetting | undefined): boolean {
  return setting === true;
}

/** Walk the three shapes of `config.agents` into a flat list. */
function collectAgentDefinitions(config: MastraPluginConfig): AnyMastraAgentDefinition[] {
  const agents = config.agents;
  if (!agents) return [];
  if (Array.isArray(agents)) return agents;
  if ("instructions" in agents) {
    return [agents as AnyMastraAgentDefinition];
  }
  return Object.values(agents);
}

/** Fill in a default `id` when the caller didn't supply one. */
function withId<T extends { id?: string }>(value: T, fallback: string): T {
  return value.id ? value : { ...value, id: fallback };
}
