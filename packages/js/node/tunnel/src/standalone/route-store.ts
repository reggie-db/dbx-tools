/** Storage-neutral tunnel route and credential repository. */
import { chmodSync, lstatSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { log, tcpPortSchema } from "@dbx-tools/shared-core";
import { z } from "zod";

import { AuthGateConfigSchema } from "../auth.ts";
import { PortrOptionsSchema } from "../portr.ts";

const logger = log.logger("tunnel/route-store");

export const TunnelRouteSchema = z
  .object({
    subdomain: PortrOptionsSchema.shape.subdomain
      .unwrap()
      .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/)
      .describe("Public Portr subdomain."),
    appPort: tcpPortSchema.describe("Existing local application port."),
    publicDomain: PortrOptionsSchema.shape.publicDomain.describe("Optional Portr public hostname."),
    restrictTo: AuthGateConfigSchema.shape.restrictTo
      .refine(
        (entries) => entries === undefined || entries.length > 0,
        "Specify at least one email pattern",
      )
      .meta({ env: [], description: AuthGateConfigSchema.shape.restrictTo.description }),
    rewriteUpstreamHost: z
      .boolean()
      .optional()
      .describe(
        "Rewrite the upstream Host and same-origin Origin to loopback for development servers (default: false).",
      ),
  })
  .describe("Standalone tunnel route.");
export type TunnelRoute = z.infer<typeof TunnelRouteSchema>;

export const TunnelSettingsSchema = z
  .object({
    portrServer: z.string().trim().min(1).optional().describe("Portr control host."),
    authAllow: z.string().trim().min(1).optional().describe("Authentication allow-list patterns."),
  })
  .describe("Shared nonsecret tunnel settings.");
export type TunnelSettings = z.infer<typeof TunnelSettingsSchema>;

/** Explicit options that a saved route and shared settings may fill in. */
export interface SavedRouteOptions extends Pick<TunnelRoute, "restrictTo"> {
  publicDomain?: string;
  portrServer?: string;
  allow?: string[];
}

/**
 * Fill the public domain, Portr server, and allow-list from a saved route and
 * the store settings. Explicit options win; a saved Portr server names
 * `<subdomain>.<server>` when the route has no domain of its own.
 */
export function mergeSavedRoute(
  options: SavedRouteOptions,
  route: Pick<TunnelRoute, "subdomain" | "publicDomain" | "restrictTo">,
  settings: TunnelSettings,
): SavedRouteOptions {
  const portrServer = options.portrServer ?? settings.portrServer;
  return {
    publicDomain:
      options.publicDomain ??
      route.publicDomain ??
      (portrServer ? `${route.subdomain}.${portrServer}` : undefined),
    portrServer,
    allow: options.allow ?? (settings.authAllow ? [settings.authAllow] : undefined),
    restrictTo: route.restrictTo,
  };
}

/** Persistent route and nonsecret settings operations shared by storage adapters. */
export interface TunnelStore {
  settings(): Promise<TunnelSettings>;
  setSettings(settings: TunnelSettings): Promise<void>;
  routes(): Promise<TunnelRoute[]>;
  route(subdomain: string): Promise<TunnelRoute | undefined>;
  put(route: TunnelRoute): Promise<void>;
  delete(subdomain: string): Promise<void>;
  close(): Promise<void>;
}

/** Explicit route-store backend and connection settings. */
export const TunnelStoreConfigSchema = z
  .discriminatedUnion("kind", [
    z.object({
      kind: z.literal("sqlite").describe("Local SQLite route store."),
      path: z.string().min(1).describe("SQLite route database path."),
    }),
    z.object({
      kind: z.literal("postgres").describe("PostgreSQL route store."),
      connectionString: z.string().min(1).describe("PostgreSQL route database connection URL."),
    }),
  ])
  .describe("Explicit route-store backend and connection settings.");

export type TunnelStoreConfig = z.infer<typeof TunnelStoreConfigSchema>;

const TunnelStoreRowSchema = z
  .object({ value: z.string().describe("JSON-encoded tunnel route or settings.") })
  .describe("SQLite tunnel-store value row.");

/** Parse an explicit SQLite path or PostgreSQL URL without binding callers to either adapter. */
export function tunnelStoreConfig(location: string): TunnelStoreConfig {
  if (/^postgres(?:ql)?:\/\//i.test(location)) {
    return { kind: "postgres", connectionString: location };
  }
  if (location.includes("://")) throw new TypeError("Unsupported tunnel store URL");
  return { kind: "sqlite", path: resolve(location) };
}

/** Use one table contract across both adapters; callers select storage explicitly. */
export async function openTunnelStore(config: TunnelStoreConfig): Promise<TunnelStore> {
  config = TunnelStoreConfigSchema.parse(config);
  if (config.kind === "sqlite") {
    mkdirSync(dirname(config.path), { recursive: true, mode: 0o700 });
    const { DatabaseSync } = await import("node:sqlite");
    if (statSync(dirname(config.path)).mode & 0o077) {
      throw new Error("Tunnel store directory must be private (mode 0700)");
    }
    try {
      const file = lstatSync(config.path);
      if (!file.isFile() || file.mode & 0o077) {
        throw new Error("Tunnel store must be a private regular file (mode 0600)");
      }
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) throw error;
    }
    const database = new DatabaseSync(config.path);
    try {
      chmodSync(config.path, 0o600);
      database.exec(
        "PRAGMA busy_timeout=10000; PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS tunnel_settings (id INTEGER PRIMARY KEY CHECK (id = 1), value TEXT NOT NULL); CREATE TABLE IF NOT EXISTS tunnel_routes (subdomain TEXT PRIMARY KEY, value TEXT NOT NULL);",
      );
    } catch (error) {
      database.close();
      throw error;
    }
    return {
      async settings() {
        const row = TunnelStoreRowSchema.nullish().parse(
          database.prepare("SELECT value FROM tunnel_settings WHERE id = 1").get(),
        );
        return TunnelSettingsSchema.parse(row ? JSON.parse(row.value) : {});
      },
      async setSettings(settings) {
        database
          .prepare(
            "INSERT INTO tunnel_settings (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
          )
          .run(JSON.stringify(TunnelSettingsSchema.parse(settings)));
      },
      async routes() {
        return database
          .prepare("SELECT value FROM tunnel_routes ORDER BY subdomain")
          .all()
          .map((row) => TunnelRouteSchema.parse(JSON.parse(TunnelStoreRowSchema.parse(row).value)));
      },
      async route(subdomain) {
        const row = TunnelStoreRowSchema.nullish().parse(
          database.prepare("SELECT value FROM tunnel_routes WHERE subdomain = ?").get(subdomain),
        );
        return row ? TunnelRouteSchema.parse(JSON.parse(row.value)) : undefined;
      },
      async put(route) {
        const parsed = TunnelRouteSchema.parse(route);
        database
          .prepare(
            "INSERT INTO tunnel_routes (subdomain, value) VALUES (?, ?) ON CONFLICT(subdomain) DO UPDATE SET value=excluded.value",
          )
          .run(parsed.subdomain, JSON.stringify(parsed));
      },
      async delete(subdomain) {
        database.prepare("DELETE FROM tunnel_routes WHERE subdomain = ?").run(subdomain);
      },
      async close() {
        database.close();
      },
    };
  }
  const { Pool } = await import("pg");
  const { handlePoolDisconnects, postgresConnectionOptions } = await import("@dbx-tools/postgres");
  const pool = handlePoolDisconnects(
    new Pool(postgresConnectionOptions({ connectionString: config.connectionString })),
    (error) => logger.warn("route store connection dropped; reconnecting on next use", { error }),
  );
  try {
    await pool.query(
      "CREATE TABLE IF NOT EXISTS tunnel_settings (id INTEGER PRIMARY KEY CHECK (id = 1), value JSONB NOT NULL)",
    );
    await pool.query(
      "CREATE TABLE IF NOT EXISTS tunnel_routes (subdomain TEXT PRIMARY KEY, value JSONB NOT NULL)",
    );
  } catch (error) {
    await pool.end();
    throw error;
  }
  return {
    async settings() {
      const result = await pool.query("SELECT value FROM tunnel_settings WHERE id = 1");
      return TunnelSettingsSchema.parse(result.rows[0]?.value ?? {});
    },
    async setSettings(settings) {
      await pool.query(
        "INSERT INTO tunnel_settings (id, value) VALUES (1, $1::jsonb) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
        [JSON.stringify(TunnelSettingsSchema.parse(settings))],
      );
    },
    async routes() {
      const result = await pool.query("SELECT value FROM tunnel_routes ORDER BY subdomain");
      return result.rows.map((row) => TunnelRouteSchema.parse(row.value));
    },
    async route(subdomain) {
      const result = await pool.query("SELECT value FROM tunnel_routes WHERE subdomain = $1", [
        subdomain,
      ]);
      return result.rows[0] ? TunnelRouteSchema.parse(result.rows[0].value) : undefined;
    },
    async put(route) {
      const parsed = TunnelRouteSchema.parse(route);
      await pool.query(
        "INSERT INTO tunnel_routes (subdomain, value) VALUES ($1, $2::jsonb) ON CONFLICT(subdomain) DO UPDATE SET value=excluded.value",
        [parsed.subdomain, JSON.stringify(parsed)],
      );
    },
    async delete(subdomain) {
      await pool.query("DELETE FROM tunnel_routes WHERE subdomain = $1", [subdomain]);
    },
    async close() {
      await pool.end();
    },
  };
}
