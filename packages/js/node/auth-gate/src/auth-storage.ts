/**
 * Better Auth database selection and migration locking.
 *
 * Callers pass a native AppKit Lakebase pool when available. Otherwise auth
 * uses SQLite in the operating system's application-data directory.
 *
 * @module
 */

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { createKyselyAdapter } from "@better-auth/kysely-adapter";
import { withFileLock } from "@dbx-tools/core";
import { type PgPoolLike, withAdvisoryLock } from "@dbx-tools/postgres";
import { log, toError } from "@dbx-tools/shared-core";
import type { BetterAuthOptions } from "better-auth";
import { getMigrations } from "better-auth/db/migration";
import envPaths from "env-paths";
import { z } from "zod";

const logger = log.logger("auth:storage");

export const AuthStorageModeSchema = z
  .enum(["auto", "lakebase", "sqlite"])
  .describe("Supported persistence choices for Better Auth state.");

export const AuthStorageConfigSchema = z
  .object({
    storage: AuthStorageModeSchema.optional().describe("Authentication storage mode."),
    schemaName: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("PostgreSQL schema for Better Auth tables and migrations."),
    sqlitePath: z
      .string()
      .trim()
      .min(1)
      .optional()
      .describe("Optional local SQLite database path."),
  })
  .strict()
  .describe("Caller-selected authentication storage configuration.");

export type AuthStorageMode = z.infer<typeof AuthStorageModeSchema>;

export type AuthStorageConfig = z.input<typeof AuthStorageConfigSchema>;

/** Authentication storage configuration after defaults and path resolution. */
export interface ResolvedAuthStorageConfig
  extends Required<Pick<AuthStorageConfig, "sqlitePath">>, Pick<AuthStorageConfig, "schemaName"> {
  mode: NonNullable<AuthStorageConfig["storage"]>;
}

/** Database adapter value accepted by Better Auth. */
export type AuthDatabase = NonNullable<BetterAuthOptions["database"]>;

/** Open authentication storage backend and its cleanup lifecycle. */
export interface AuthStorage {
  kind: Exclude<AuthStorageMode, "auto">;
  database: Exclude<AuthDatabase, (...arguments_: never[]) => unknown>;
  pool?: PgPoolLike & Extract<AuthDatabase, { connect: unknown }>;
  path?: string;
  fallback?: () => Promise<AuthStorage>;
  close(): Promise<void>;
}

const MIGRATION_LOCK = ["auth", "better-auth", "migrations"] as const;

/** Resolve explicit or environment-driven authentication storage settings. */
export function resolveAuthStorageConfig(
  config: AuthStorageConfig = {},
): ResolvedAuthStorageConfig {
  const parsed = AuthStorageConfigSchema.parse({
    storage: config.storage,
    sqlitePath: config.sqlitePath,
    schemaName: config.schemaName,
  });
  const mode = parsed.storage ?? "auto";
  const dataDirectory = envPaths("dbx-tools", { suffix: "" }).data;
  return {
    mode,
    sqlitePath: resolve(parsed.sqlitePath ?? resolve(dataDirectory, "auth", "auth.sqlite")),
    ...(parsed.schemaName ? { schemaName: parsed.schemaName } : {}),
  };
}

/** Return whether the resolved authentication storage uses Lakebase. */
export function shouldUseLakebase(config: AuthStorageConfig = {}): boolean {
  const resolved = resolveAuthStorageConfig(config);
  if (resolved.mode === "lakebase") return true;
  if (resolved.mode === "sqlite") return false;
  return Boolean(process.env.LAKEBASE_ENDPOINT ?? process.env.PGHOST);
}

/** Create the configured Better Auth storage backend. */
export async function createAuthStorage(
  config: AuthStorageConfig,
  pool?: AuthStorage["pool"],
): Promise<AuthStorage> {
  const resolved = resolveAuthStorageConfig(config);
  if (pool && resolved.mode !== "sqlite") {
    let database: AuthStorage["database"] = pool;
    if (resolved.schemaName) {
      const { kysely } = await createKyselyAdapter({ database: pool });
      if (!kysely) throw new Error("Better Auth could not initialize PostgreSQL storage");
      database = {
        db: kysely,
        type: "postgres",
        schemaName: resolved.schemaName,
        transaction: true,
      };
    }
    return {
      kind: "lakebase",
      database,
      pool,
      ...(resolved.mode === "auto"
        ? {
            fallback: () =>
              createAuthStorage({ storage: "sqlite", sqlitePath: resolved.sqlitePath }),
          }
        : {}),
      close: async () => undefined,
    };
  }
  if (resolved.mode === "lakebase") {
    throw new Error("auth storage is lakebase but no Lakebase pool was supplied");
  }

  mkdirSync(dirname(resolved.sqlitePath), { recursive: true });
  const database = await openSqlite(resolved.sqlitePath);
  return {
    kind: "sqlite",
    database,
    path: resolved.sqlitePath,
    close: async () => {
      database.close();
    },
  };
}

/** Migrate native auth storage, selecting SQLite on an automatic PostgreSQL startup failure. */
export async function migrateAuth(
  options: BetterAuthOptions,
  storage: AuthStorage,
): Promise<AuthStorage> {
  const run = async (): Promise<void> => {
    const migrations = await getMigrations(options);
    await migrations.runMigrations();
  };

  if (storage.kind === "lakebase" && storage.pool) {
    try {
      await withAdvisoryLock(storage.pool, MIGRATION_LOCK, run);
      return storage;
    } catch (error) {
      if (!storage.fallback) throw error;
      const fallback = await storage.fallback();
      logger.warn(
        "PostgreSQL auth storage unavailable; using local SQLite, not redeploy-safe on ephemeral disks",
        {
          path: fallback.path,
          error: toError(error),
        },
      );
      try {
        return await migrateAuth({ ...options, database: fallback.database }, fallback);
      } catch (fallbackError) {
        await fallback.close();
        throw fallbackError;
      }
    }
  }
  await withFileLock(MIGRATION_LOCK, run);
  return storage;
}

async function openSqlite(
  path: string,
): Promise<Extract<AuthDatabase, { exec: unknown; close: unknown }>> {
  if (process.versions.bun) {
    const specifier = "bun:sqlite";
    const { Database } = await import(specifier);
    const database: Awaited<ReturnType<typeof openSqlite>> = new Database(path, {
      create: true,
      strict: true,
    });
    database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");
    return database;
  }
  const { DatabaseSync } = await import("node:sqlite");
  const database = new DatabaseSync(path);
  database.exec("PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON");
  return database;
}
