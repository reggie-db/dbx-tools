/**
 * AppKit environment auto-configuration without loading native AppKit.
 *
 * @module
 */

import { resolveProfile } from "@dbx-tools/auth";
import { log, tieAbortSignal } from "@dbx-tools/shared-core";

import { resolveAutoConfigurePolicy } from "../_auto-configure.ts";
import { applyLakebaseEnv, type LakebaseConnection } from "../lakebase-resolver.ts";
import type { LakebaseProvisionTarget } from "../provision.ts";

const logger = log.logger("appkit");

/**
 * What auto-configuration does before AppKit boots.
 *
 * - `"provision"` resolves Lakebase environment and grants configured targets.
 * - `"env"` resolves only the Lakebase environment.
 */
export type AutoConfigureMode = "env" | "provision";

/** Native-plugin-shaped entry used only to determine database demand. */
export interface AutoConfigurePlugin {
  readonly name: string;
}

/** Inputs accepted by the native-free auto-configuration entry point. */
export interface AutoConfigureOptions {
  readonly plugins?: readonly AutoConfigurePlugin[];
  readonly autoConfigure?: AutoConfigureMode | false;
  readonly lakebaseProvisionTargets?: readonly LakebaseProvisionTarget[];
}

/**
 * Upper bound on boot-time auto-configuration. The budget covers project
 * creation, endpoint readiness, and optional Lakebase grants.
 */
const AUTO_CONFIGURE_TIMEOUT_MS = 11 * 60_000;

/** Run enabled auto-configuration without importing or starting native AppKit. */
export async function autoConfigure(
  config?: AutoConfigureOptions,
  signal?: AbortSignal,
): Promise<LakebaseConnection | undefined> {
  const bundleProfile = applyDefaultProfile();
  const plugins = (config?.plugins ?? []).map((entry) => entry.name);
  const policy = resolveAutoConfigurePolicy(plugins, config?.autoConfigure);
  logger.debug("autoConfigure: start", {
    ...policy,
    plugins,
    timeoutMs: AUTO_CONFIGURE_TIMEOUT_MS,
    callerSignal: Boolean(signal),
  });

  if (!policy.shouldResolve) {
    logger.debug("autoConfigure: skip", { ...policy, plugins });
    logger.info("ready", {
      autoConfigure: policy.mode,
      lakebasePluginPresent: policy.lakebasePluginPresent,
      databasePluginPresent: policy.databasePluginPresent,
      provisioned: false,
      skippedReason: policy.skippedReason,
    });
    return undefined;
  }

  const controller = new AbortController();
  tieAbortSignal(controller, signal);
  tieAbortSignal(controller, AbortSignal.timeout(AUTO_CONFIGURE_TIMEOUT_MS));

  let provisionTargets: readonly LakebaseProvisionTarget[] = [];
  if (policy.provision) {
    const { resolveLakebaseProvisionTargets } = await import("../provision.ts");
    provisionTargets = resolveLakebaseProvisionTargets(config?.lakebaseProvisionTargets);
  }
  const resolved = await autoConfigureLakebase(provisionTargets, controller.signal, bundleProfile);
  logger.debug("autoConfigure: done", {
    mode: policy.mode,
    lakebasePluginPresent: policy.lakebasePluginPresent,
    databasePluginPresent: policy.databasePluginPresent,
    provisioned: policy.provision,
    ...redactLakebaseConnection(resolved),
  });
  logger.info("ready", {
    autoConfigure: policy.mode,
    lakebasePluginPresent: policy.lakebasePluginPresent,
    databasePluginPresent: policy.databasePluginPresent,
    provisioned: policy.provision,
  });
  return resolved;
}

async function autoConfigureLakebase(
  provisionTargets: readonly LakebaseProvisionTarget[],
  signal: AbortSignal,
  bundleProfile?: string,
): Promise<LakebaseConnection> {
  logger.debug("autoConfigureLakebase: applyLakebaseEnv");
  const { resolved, user } = await applyLakebaseEnv({ bundleProfile }, signal);
  logger.debug("autoConfigureLakebase: env applied", {
    ...redactLakebaseConnection(resolved),
    user,
    env: {
      LAKEBASE_ENDPOINT: process.env.LAKEBASE_ENDPOINT,
      PGHOST: process.env.PGHOST,
      PGPORT: process.env.PGPORT,
      PGDATABASE: process.env.PGDATABASE,
      PGUSER: process.env.PGUSER,
      PGSSLMODE: process.env.PGSSLMODE,
    },
  });
  logger.info("env updated", { ...redactLakebaseConnection(resolved), user });
  if (resolved.host) {
    // Lazy import: the readiness module pulls native AppKit and the Postgres
    // SDK, which the native-free ./auto-configure entry point must not load.
    const { ensureLakebaseConnectable } = await import("../lakebase-readiness.ts");
    await ensureLakebaseConnectable(resolved, user, bundleProfile, signal);
  } else {
    logger.debug("autoConfigureLakebase: skip readiness wait (no resolved host)", {
      ...redactLakebaseConnection(resolved),
    });
  }
  if (provisionTargets.length === 0) {
    logger.debug("autoConfigureLakebase: skip provision (mode=env)");
    return resolved;
  }

  const { provisionLakebaseAccess } = await import("../provision.ts");
  logger.debug("autoConfigureLakebase: provisionLakebaseAccess", {
    user,
    targets: provisionTargets,
  });
  await provisionLakebaseAccess(user, provisionTargets, logger);
  logger.debug("autoConfigureLakebase: provisionLakebaseAccess done");
  return resolved;
}

function applyDefaultProfile(): string | undefined {
  const configured = process.env.DATABRICKS_CONFIG_PROFILE?.trim();
  const resolved = resolveProfile(configured ? { profile: configured } : {});
  if (!resolved) {
    delete process.env.DATABRICKS_CONFIG_PROFILE;
    return undefined;
  }
  process.env.DATABRICKS_CONFIG_PROFILE = resolved.name;
  return resolved.name;
}

/** Remove connection fields that must not be written to logs. */
export function redactLakebaseConnection(resolved: LakebaseConnection): Record<string, unknown> {
  return {
    project: resolved.project,
    branch: resolved.branch,
    endpoint: resolved.endpoint,
    database: resolved.database,
    host: resolved.host,
    port: resolved.port,
    sslMode: resolved.sslMode,
  };
}
