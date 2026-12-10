import { basename } from "node:path";
import type { BasePluginConfig } from "@databricks/appkit";
import { configUtils, root } from "@dbx-tools/core";
import { Ssh2PatchModeSchema, SshTransportModeSchema } from "@dbx-tools/lakebox";
import { LAKEBOX_DEFAULT_ROUTE_PREFIX } from "@dbx-tools/shared-lakebox";
import { z } from "zod";

/** Field metadata for options read only from explicit plugin config. */
const NO_ENV = { env: [] as string[] };
const APPLICATION_CONFIG_KEY = "LAKEBOX_APPLICATION";
const IDLE_TIMEOUT_CONFIG_KEY = "LAKEBOX_IDLE_TIMEOUT_SECONDS";
const SSH_TRANSPORT_CONFIG_KEY = "LAKEBOX_SSH_TRANSPORT";
const SSH2_PATCH_CONFIG_KEY = "LAKEBOX_SSH_SSH2_PATCH";

function defaultApplication(): string {
  return (
    configUtils.text("DATABRICKS_APP_NAME", configUtils.ENV_ONLY) ??
    basename(root() ?? process.cwd())
  );
}

export const LakeboxPluginConfigSchema = z
  .object({
    auto: z
      .boolean()
      .default(true)
      .describe("Whether commands, services, and routes create or start the app Lakebox on demand.")
      .meta(NO_ENV),
    application: z
      .string()
      .trim()
      .min(1)
      .default(defaultApplication)
      .describe(
        `Stable application key for the persisted Lakebox resource ID. Defaults to ${configUtils.name(APPLICATION_CONFIG_KEY)}, then DATABRICKS_APP_NAME, then the project directory name.`,
      )
      .meta({ env: APPLICATION_CONFIG_KEY }),
    idleTimeoutSeconds: z
      .number()
      .int()
      .min(60)
      .max(86_400)
      .default(3_600)
      .describe(
        `Platform idle timeout that stops the Lakebox after inactivity, from 60 to 86400 seconds. Configure with ${configUtils.name(IDLE_TIMEOUT_CONFIG_KEY)}.`,
      )
      .meta({ env: IDLE_TIMEOUT_CONFIG_KEY }),
    routePrefix: z
      .string()
      .startsWith("/")
      .default(LAKEBOX_DEFAULT_ROUTE_PREFIX)
      .describe("AppKit root path for user service routes.")
      .meta(NO_ENV),
    gatewayPort: z
      .number()
      .int()
      .min(1)
      .max(65535)
      .default(2222)
      .describe("Lakebox SSH gateway port.")
      .meta(NO_ENV),
    connectTimeoutMs: z
      .number()
      .int()
      .positive()
      .default(30_000)
      .describe("SSH connection timeout in milliseconds.")
      .meta(NO_ENV),
    commandTimeoutMs: z
      .number()
      .int()
      .positive()
      .default(120_000)
      .describe("Default command timeout in milliseconds.")
      .meta(NO_ENV),
    metricsIntervalSeconds: z
      .number()
      .int()
      .min(1)
      .max(300)
      .default(5)
      .describe("Interval between metrics samples while the Lakebox runs.")
      .meta(NO_ENV),
    sshTransport: SshTransportModeSchema.describe(
      `SSH transport: auto, openssh, or ssh2. Configure with ${configUtils.name(SSH_TRANSPORT_CONFIG_KEY)}.`,
    ).meta({ env: SSH_TRANSPORT_CONFIG_KEY }),
    ssh2Patch: Ssh2PatchModeSchema.describe(
      `ssh2 missing-exec-reply workaround: auto, true, or false. Configure with ${configUtils.name(SSH2_PATCH_CONFIG_KEY)}.`,
    ).meta({ env: SSH2_PATCH_CONFIG_KEY }),
    keyDirectory: z
      .string()
      .min(1)
      .optional()
      .describe("Server-side directory for the app SSH key and gateway host keys.")
      .meta(NO_ENV),
  })
  .strict()
  .describe("Serializable Lakebox AppKit plugin configuration.");

export type SerializableLakeboxPluginConfig = z.input<typeof LakeboxPluginConfigSchema>;
export type ResolvedLakeboxPluginConfig = z.output<typeof LakeboxPluginConfigSchema>;

/**
 * Configuration accepted by the Lakebox AppKit plugin.
 *
 * Pass a shared runtime when the plugin and the Mastra workspace resolver must
 * use the same sessions, routes, and metrics.
 */
export type LakeboxPluginConfig = BasePluginConfig &
  Partial<SerializableLakeboxPluginConfig> & {
    runtime?: import("./runtime.ts").LakeboxRuntime;
  };

/**
 * Resolves explicit values over configUtils values and schema defaults.
 * AppKit-only fields such as `runtime` and `name` are outside the schema and
 * ignored.
 *
 * @throws When a configured value has an invalid type or range.
 */
export function resolveLakeboxPluginConfig(
  config: LakeboxPluginConfig = {},
): ResolvedLakeboxPluginConfig {
  return configUtils.resolveOpts(LakeboxPluginConfigSchema, config);
}
