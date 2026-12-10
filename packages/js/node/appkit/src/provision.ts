/**
 * Lakebase grant provisioning for AppKit and consuming applications.
 *
 * AppKit's persistent cache uses the `appkit` schema. Local development can
 * grant the resolved application role access before AppKit initializes, and
 * consuming applications can add schema-wide or table-specific targets. A
 * schema target is attempted first; explicit tables under it remain fallbacks
 * and run only when the schema-wide transaction cannot be applied.
 *
 * Boot grant provisioning never creates schemas or tables. It is skipped inside a
 * Databricks App, where the app service principal cannot grant and its
 * PostgreSQL role does not exist until its first connection.
 * Plugin storage uses `prepareLakebaseSchema` separately, with a captured native
 * pool, to create a dedicated schema and normalize its application writer roles.
 *
 * @module
 */

import { createLakebasePool, ValidationError, type LakebasePool } from "@databricks/appkit";
import { configUtils } from "@dbx-tools/core";
import { createWorkspaceClient } from "@dbx-tools/databricks";
import { postgresConnectionOptions, quotePostgresIdentifier } from "@dbx-tools/postgres";
import { log, isDatabricksAppEnv, parseList, toError, type Logger } from "@dbx-tools/shared-core";
import { z } from "zod";

const defaultLogger = log.logger("provision");

/** Logical config key for additional Lakebase provisioning targets. */
export const LAKEBASE_PROVISION_TARGETS_CONFIG_KEY = "APPKIT_LAKEBASE_PROVISION_TARGETS";

/** Native AppKit's default persistent-storage schema. */
export const APPKIT_STORAGE_SCHEMA = "appkit";

/** Targets always provisioned before consuming-application additions. */
export const DEFAULT_LAKEBASE_PROVISION_TARGETS = [
  APPKIT_STORAGE_SCHEMA,
  "mastra_instance",
] as const;

const POSTGRES_IDENTIFIER_PATTERN = /^[A-Za-z_][A-Za-z0-9_$]{0,62}$/;

/** A PostgreSQL `schema` or `schema.table` provisioning target. */
export const LakebaseProvisionTargetSchema = z
  .string()
  .trim()
  .min(1)
  .superRefine((value, context) => {
    const identifiers = value.split(".");
    if (
      identifiers.length > 2 ||
      identifiers.some((identifier) => !POSTGRES_IDENTIFIER_PATTERN.test(identifier))
    ) {
      context.addIssue({
        code: "custom",
        message: "Expected a PostgreSQL schema or schema.table target",
      });
    }
  })
  .describe("PostgreSQL schema or schema.table to grant to the resolved application role.");

/** PostgreSQL schema or table provisioning target. */
export type LakebaseProvisionTarget = z.infer<typeof LakebaseProvisionTargetSchema>;

/** Parsed target used by the in-process provisioning plan. */
interface ParsedProvisionTarget {
  /** Original normalized target. */
  readonly value: LakebaseProvisionTarget;
  /** PostgreSQL schema name. */
  readonly schema: string;
  /** PostgreSQL table name, absent for a schema-wide target. */
  readonly table?: string;
}

/**
 * Characters a Lakebase Postgres role can legitimately contain: workspace
 * identities are emails, service principals are UUIDs.
 */
const ROLE_PATTERN = /^[A-Za-z0-9._@+-]{1,255}$/;

/**
 * Provisioning runs at boot as the local developer identity, before any plugin
 * exists, so it is outside AppKit's interceptor chain and inherits no timeout
 * from it. Both bounds are explicit for that reason.
 */
const CONNECT_TIMEOUT_MS = 10_000;
const STATEMENT_TIMEOUT_MS = 15_000;

function parseTarget(target: string): ParsedProvisionTarget {
  const value = LakebaseProvisionTargetSchema.parse(target);
  const [schema, table] = value.split(".");
  return { value, schema: schema!, ...(table ? { table } : {}) };
}

/**
 * Resolve the built-in AppKit target plus configured and environment targets.
 *
 * The option and `DBX_TOOLS_APPKIT_LAKEBASE_PROVISION_TARGETS` are additive.
 * Exact duplicates are removed. A table under a configured schema remains in
 * the plan as a fallback: provisioning skips it after a successful schema-wide
 * transaction and attempts it only when that broader grant fails.
 */
export function resolveLakebaseProvisionTargets(
  configured?: readonly string[],
): LakebaseProvisionTarget[] {
  const environment = parseList(configUtils.text(LAKEBASE_PROVISION_TARGETS_CONFIG_KEY));
  const normalized = [
    ...DEFAULT_LAKEBASE_PROVISION_TARGETS,
    ...parseList(configured),
    ...environment,
  ].map((target) => LakebaseProvisionTargetSchema.parse(target));
  return [...new Set(normalized)];
}

function validateRole(role: string): void {
  if (!ROLE_PATTERN.test(role)) {
    throw ValidationError.invalidValue("role", role, "a Postgres role name");
  }
}

/**
 * Idempotent grants for one schema or table target.
 *
 * Schema grants include existing and future tables and sequences. A table
 * target grants only that table so it can succeed when the caller owns the
 * table but cannot modify schema-wide privileges.
 */
export function lakebaseGrantStatements(
  target: string,
  role: string,
  options: { grantOption?: boolean } = {},
): readonly string[] {
  validateRole(role);
  const parsed = parseTarget(target);
  const schema = quotePostgresIdentifier(parsed.schema);
  const grantee = quotePostgresIdentifier(role);
  const grantOption = options.grantOption ? " WITH GRANT OPTION" : "";
  if (parsed.table) {
    const table = `${schema}.${quotePostgresIdentifier(parsed.table)}`;
    return [`GRANT ALL PRIVILEGES ON TABLE ${table} TO ${grantee}${grantOption}`];
  }
  return [
    `GRANT USAGE, CREATE ON SCHEMA ${schema} TO ${grantee}${grantOption}`,
    `GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA ${schema} TO ${grantee}${grantOption}`,
    `GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA ${schema} TO ${grantee}${grantOption}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON TABLES TO ${grantee}${grantOption}`,
    `ALTER DEFAULT PRIVILEGES IN SCHEMA ${schema} GRANT ALL ON SEQUENCES TO ${grantee}${grantOption}`,
  ];
}

/** In-process preparation settings for app-owned storage consumed by a plugin. */
export interface LakebaseSchemaOptions {
  /** Dedicated PostgreSQL schema shared across local and deployed identities. */
  readonly schema: string;
  /** Existing application storage schema whose writer roles may also use this storage. */
  readonly accessSchema?: string;
}

/**
 * Prepare dedicated storage before publishing credentials to a sidecar.
 *
 * Reuses the existing application schema's owner and explicitly authorized
 * writer roles, excluding PUBLIC and read-only grants. Grants are scoped to the
 * destination schema, its objects, and objects subsequently created by this
 * connecting role. Grant options let either application identity normalize
 * existing objects on later launches. Each creator runs this before its DDL.
 *
 * Uses the caller's captured native service pool without resolving another
 * identity. Unlike best-effort boot grants, preparation is transactional and
 * fails closed; no endpoint should be minted on failure.
 */
export async function prepareLakebaseSchema(
  pool: Pick<LakebasePool, "connect">,
  options: LakebaseSchemaOptions,
): Promise<void> {
  const target = parseTarget(options.schema);
  const source = parseTarget(options.accessSchema ?? APPKIT_STORAGE_SCHEMA);
  if (
    target.table ||
    source.table ||
    target.schema === source.schema ||
    target.schema === "public" ||
    target.schema === "information_schema" ||
    target.schema.startsWith("pg_")
  ) {
    throw new TypeError("Dedicated storage requires distinct schema names, not table targets.");
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT set_config('statement_timeout', $1, true)", [
      String(STATEMENT_TIMEOUT_MS),
    ]);
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [
      `appkit:schema:${target.schema}`,
    ]);
    const writers = await client.query<{ role: string }>(
      `SELECT DISTINCT writer.rolname AS role
       FROM pg_namespace AS source
       CROSS JOIN LATERAL aclexplode(COALESCE(source.nspacl, acldefault('n', source.nspowner))) AS access
       JOIN pg_roles AS writer ON writer.oid = access.grantee OR writer.oid = source.nspowner
       WHERE source.nspname = $1 AND access.grantee <> 0
         AND has_schema_privilege(writer.oid, source.oid, 'USAGE')
         AND has_schema_privilege(writer.oid, source.oid, 'CREATE')
         AND has_schema_privilege(current_user, source.oid, 'USAGE')
         AND has_schema_privilege(current_user, source.oid, 'CREATE')`,
      [source.schema],
    );
    if (!writers.rows.length) {
      throw new Error("Application storage schema is missing or does not authorize this writer.");
    }
    const existing = await client.query("SELECT 1 FROM pg_namespace WHERE nspname = $1", [
      target.schema,
    ]);
    if (!existing.rowCount) {
      await client.query(`CREATE SCHEMA ${quotePostgresIdentifier(target.schema)}`);
    }
    for (const { role } of writers.rows) {
      const statements = lakebaseGrantStatements(target.schema, role, { grantOption: true });
      const schemaGrant = await client.query<{ ready: boolean }>(
        `SELECT has_schema_privilege($1, $2, 'USAGE WITH GRANT OPTION')
                AND has_schema_privilege($1, $2, 'CREATE WITH GRANT OPTION') AS ready`,
        [role, target.schema],
      );
      // Never grant options back to their grantor. PostgreSQL rejects cycles,
      // including attempts to grant an owner privileges it already possesses.
      if (!schemaGrant.rows[0]?.ready) await client.query(statements[0]!);
      const tables = await client.query<{ name: string }>(
        `SELECT object.relname AS name FROM pg_class AS object
         JOIN pg_namespace AS storage ON storage.oid = object.relnamespace
         WHERE storage.nspname = $2 AND object.relkind IN ('r', 'p', 'v', 'm', 'f')
           AND NOT (
             has_table_privilege($1, object.oid, 'SELECT WITH GRANT OPTION')
             AND has_table_privilege($1, object.oid, 'INSERT WITH GRANT OPTION')
             AND has_table_privilege($1, object.oid, 'UPDATE WITH GRANT OPTION')
             AND has_table_privilege($1, object.oid, 'DELETE WITH GRANT OPTION')
           )`,
        [role, target.schema],
      );
      for (const { name } of tables.rows) {
        await client.query(
          `GRANT ALL PRIVILEGES ON TABLE ${quotePostgresIdentifier(target.schema)}.${quotePostgresIdentifier(name)} TO ${quotePostgresIdentifier(role)} WITH GRANT OPTION`,
        );
      }
      const sequences = await client.query<{ name: string }>(
        `SELECT object.relname AS name FROM pg_class AS object
         JOIN pg_namespace AS storage ON storage.oid = object.relnamespace
         WHERE storage.nspname = $2 AND object.relkind = 'S'
           AND NOT (
             has_sequence_privilege($1, object.oid, 'USAGE WITH GRANT OPTION')
             AND has_sequence_privilege($1, object.oid, 'SELECT WITH GRANT OPTION')
             AND has_sequence_privilege($1, object.oid, 'UPDATE WITH GRANT OPTION')
           )`,
        [role, target.schema],
      );
      for (const { name } of sequences.rows) {
        await client.query(
          `GRANT ALL PRIVILEGES ON SEQUENCE ${quotePostgresIdentifier(target.schema)}.${quotePostgresIdentifier(name)} TO ${quotePostgresIdentifier(role)} WITH GRANT OPTION`,
        );
      }
      for (const statement of statements.slice(3)) {
        await client.query(statement);
      }
      // PostgreSQL may warn instead of throwing when GRANT has no effect.
      // Verify effective access before handing the connection to a consumer.
      const verified = await client.query<{ ready: boolean }>(
        `SELECT
           has_schema_privilege($1, $2, 'USAGE WITH GRANT OPTION')
           AND has_schema_privilege($1, $2, 'CREATE WITH GRANT OPTION')
           AND NOT EXISTS (
             SELECT 1 FROM pg_class AS object
             JOIN pg_namespace AS storage ON storage.oid = object.relnamespace
             WHERE storage.nspname = $2 AND object.relkind IN ('r', 'p')
               AND NOT (
                 has_table_privilege($1, object.oid, 'SELECT WITH GRANT OPTION')
                 AND has_table_privilege($1, object.oid, 'INSERT WITH GRANT OPTION')
                 AND has_table_privilege($1, object.oid, 'UPDATE WITH GRANT OPTION')
                 AND has_table_privilege($1, object.oid, 'DELETE WITH GRANT OPTION')
               )
           )
           AND NOT EXISTS (
             SELECT 1 FROM pg_class AS object
             JOIN pg_namespace AS storage ON storage.oid = object.relnamespace
             WHERE storage.nspname = $2 AND object.relkind = 'S'
               AND NOT (
                 has_sequence_privilege($1, object.oid, 'USAGE WITH GRANT OPTION')
                 AND has_sequence_privilege($1, object.oid, 'SELECT WITH GRANT OPTION')
                 AND has_sequence_privilege($1, object.oid, 'UPDATE WITH GRANT OPTION')
               )
           ) AS ready`,
        [role, target.schema],
      );
      if (!verified.rows[0]?.ready) {
        throw new Error("Dedicated storage permissions could not be normalized.");
      }
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK").catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

/** Minimal PostgreSQL client used by the in-process provisioning plan. */
export interface LakebaseProvisionClient {
  /** Execute one parameterized or transaction-control statement. */
  query(text: string, values?: unknown[]): Promise<{ readonly rowCount: number | null }>;
}

async function targetExists(client: LakebaseProvisionClient, target: ParsedProvisionTarget) {
  if (!target.table) {
    const found = await client.query(
      "SELECT 1 FROM information_schema.schemata WHERE schema_name = $1",
      [target.schema],
    );
    return found.rowCount !== 0;
  }
  const found = await client.query(
    "SELECT 1 FROM pg_catalog.pg_class AS table_class JOIN pg_catalog.pg_namespace AS table_schema ON table_schema.oid = table_class.relnamespace WHERE table_schema.nspname = $1 AND table_class.relname = $2 AND table_class.relkind IN ('r', 'p', 'v', 'm', 'f')",
    [target.schema, target.table],
  );
  return found.rowCount !== 0;
}

async function provisionTarget(
  client: LakebaseProvisionClient,
  target: ParsedProvisionTarget,
  role: string,
  logger: Logger,
): Promise<boolean> {
  try {
    if (!(await targetExists(client, target))) {
      logger.debug("autopg: skip absent provisioning target", { target: target.value });
      return false;
    }
    await client.query("BEGIN");
    try {
      for (const sql of lakebaseGrantStatements(target.value, role)) {
        await client.query(sql);
      }
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK").catch(() => {});
      throw error;
    }
    logger.info("autopg: granted Lakebase target", { target: target.value, role });
    return true;
  } catch (error) {
    logger.warn("autopg: Lakebase target provisioning failed (continuing)", {
      target: target.value,
      error: toError(error),
    });
    return false;
  }
}

/**
 * Apply a resolved target list through an existing PostgreSQL client.
 *
 * Schema targets run first. Tables under a successfully granted schema are
 * skipped; if the schema transaction fails, those table targets remain
 * independent fallbacks. Missing schemas and tables are debug-logged and
 * skipped without issuing grant statements.
 */
export async function applyLakebaseProvisionTargets(
  client: LakebaseProvisionClient,
  role: string,
  targets: readonly string[],
  logger: Logger = defaultLogger,
): Promise<void> {
  validateRole(role);
  const parsed = [...new Set(targets)].map(parseTarget);
  const schemas = parsed.filter((target) => !target.table);
  const tables = parsed.filter((target) => target.table);
  const provisionedSchemas = new Set<string>();
  for (const target of schemas) {
    if (await provisionTarget(client, target, role, logger)) {
      provisionedSchemas.add(target.schema);
    }
  }
  for (const target of tables) {
    if (provisionedSchemas.has(target.schema)) {
      logger.debug("autopg: skip table covered by schema grant", { target: target.value });
      continue;
    }
    await provisionTarget(client, target, role, logger);
  }
}

/**
 * Grant `role` rights on existing Lakebase schemas and tables.
 *
 * Schema targets run before table targets. A successful schema-wide transaction
 * suppresses its table targets; if it fails, each explicit table is attempted
 * independently. Failures are logged and never block startup.
 *
 * @param role - Postgres role to grant to and connect as; skips when undefined.
 * @param targets - Existing schemas or schema.table targets to grant.
 * @param logger - Logger to report progress on. Defaults to this module's.
 *
 * @example
 * import { provision } from "@dbx-tools/appkit";
 *
 * await provision.provisionLakebaseAccess(
 *   "app-service-principal@databricks.com",
 *   ["appkit", "reporting", "operations.events"],
 * );
 */
export async function provisionLakebaseAccess(
  role: string | undefined,
  targets: readonly string[] = DEFAULT_LAKEBASE_PROVISION_TARGETS,
  logger: Logger = defaultLogger,
): Promise<void> {
  if (isDatabricksAppEnv()) {
    logger.debug("autopg: skip Lakebase provisioning (inside a Databricks App)");
    return;
  }
  if (!role) {
    logger.warn("autopg: skip Lakebase provisioning (could not resolve connecting role)");
    return;
  }
  validateRole(role);

  // Pass `user` explicitly: auto-configuration resolves the connection target
  // (host/database/endpoint) but not the identity, so createLakebasePool's
  // synchronous username lookup would otherwise throw. The auth-backed AppKit
  // client retains dbx-tools profile selection and interactive CLI recovery.
  const workspaceClient = await createWorkspaceClient();
  const pool = createLakebasePool(
    postgresConnectionOptions({
      user: role,
      workspaceClient,
      connectionTimeoutMillis: CONNECT_TIMEOUT_MS,
      statement_timeout: STATEMENT_TIMEOUT_MS,
    }),
  );
  const client = await pool.connect();
  try {
    await applyLakebaseProvisionTargets(client, role, targets, logger);
  } finally {
    client.release();
    await pool.end().catch(() => {});
  }
}
