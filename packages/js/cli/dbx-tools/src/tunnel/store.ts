/** Storage-neutral tunnel route and credential repository. */
import { chmodSync, lstatSync, mkdirSync, statSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { z } from "zod";

export const TunnelRouteSchema = z
  .object({
    subdomain: z
      .string()
      .regex(/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/)
      .describe("Public Portr subdomain."),
    appPort: z.number().int().min(1).max(65535).describe("Existing local application port."),
    projectDir: z.string().min(1).describe("Project directory where the tunnel runs."),
    publicDomain: z.string().optional().describe("Optional Portr public hostname."),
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

export interface TunnelStore {
  settings(): Promise<TunnelSettings>;
  setSettings(settings: TunnelSettings): Promise<void>;
  routes(): Promise<TunnelRoute[]>;
  route(subdomain: string): Promise<TunnelRoute | undefined>;
  put(route: TunnelRoute): Promise<void>;
  delete(subdomain: string): Promise<void>;
  close(): Promise<void>;
}

export type TunnelStoreConfig =
  { kind: "sqlite"; path: string } | { kind: "postgres"; connectionString: string };

/** Parse an explicit SQLite path or PostgreSQL URL without binding callers to either adapter. */
export function tunnelStoreConfig(location: string): TunnelStoreConfig {
  if (/^postgres(?:ql)?:\/\//i.test(location))
    return { kind: "postgres", connectionString: location };
  if (location.includes("://")) throw new TypeError("Unsupported tunnel store URL");
  return { kind: "sqlite", path: resolve(location) };
}

/** Use one table contract across both adapters; callers select storage explicitly. */
export async function openTunnelStore(config: TunnelStoreConfig): Promise<TunnelStore> {
  if (config.kind === "sqlite") {
    mkdirSync(dirname(config.path), { recursive: true, mode: 0o700 });
    const specifier = "bun:sqlite";
    interface SqliteStatement {
      get(...args: (string | number)[]): unknown;
      all(...args: (string | number)[]): unknown[];
      run(...args: (string | number)[]): unknown;
    }
    interface SqliteDatabase {
      exec(sql: string): void;
      query(sql: string): SqliteStatement;
      close(): void;
    }
    const { Database } = (await import(specifier)) as {
      Database: new (path: string, options: { create: boolean; strict: boolean }) => SqliteDatabase;
    };
    if (statSync(dirname(config.path)).mode & 0o077)
      throw new Error("Tunnel store directory must be private (mode 0700)");
    try {
      const file = lstatSync(config.path);
      if (!file.isFile() || file.mode & 0o077)
        throw new Error("Tunnel store must be a private regular file (mode 0600)");
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code !== "ENOENT") throw error;
    }
    const database = new Database(config.path, { create: true, strict: true });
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
        const row = database.query("SELECT value FROM tunnel_settings WHERE id = 1").get() as {
          value: string;
        } | null;
        return TunnelSettingsSchema.parse(row ? JSON.parse(row.value) : {});
      },
      async setSettings(settings) {
        database
          .query(
            "INSERT INTO tunnel_settings (id, value) VALUES (1, ?) ON CONFLICT(id) DO UPDATE SET value=excluded.value",
          )
          .run(JSON.stringify(TunnelSettingsSchema.parse(settings)));
      },
      async routes() {
        return (
          database.query("SELECT value FROM tunnel_routes ORDER BY subdomain").all() as {
            value: string;
          }[]
        ).map((row) => TunnelRouteSchema.parse(JSON.parse(row.value)));
      },
      async route(subdomain) {
        const row = database
          .query("SELECT value FROM tunnel_routes WHERE subdomain = ?")
          .get(subdomain) as { value: string } | null;
        return row ? TunnelRouteSchema.parse(JSON.parse(row.value)) : undefined;
      },
      async put(route) {
        const parsed = TunnelRouteSchema.parse(route);
        database
          .query(
            "INSERT INTO tunnel_routes (subdomain, value) VALUES (?, ?) ON CONFLICT(subdomain) DO UPDATE SET value=excluded.value",
          )
          .run(parsed.subdomain, JSON.stringify(parsed));
      },
      async delete(subdomain) {
        database.query("DELETE FROM tunnel_routes WHERE subdomain = ?").run(subdomain);
      },
      async close() {
        database.close();
      },
    };
  }
  const { Pool } = await import("pg");
  const { postgresConnectionOptions } = await import("@dbx-tools/postgres");
  const pool = new Pool(postgresConnectionOptions({ connectionString: config.connectionString }));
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
