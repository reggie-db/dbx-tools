/**
 * Runtime packages each `dbx` command installs on first use.
 *
 * The CLI keeps only its bootstrap runtime (Commander, argument binding, the
 * installer, and the shared helpers) as hard dependencies. Everything a command
 * needs beyond that is an optional peer of this package; the Projen package
 * declaration derives those peers from this table, and the lazy installer reads
 * the pinned version of each package from the installed manifest.
 *
 * A listed package is either imported by the command's modules or an optional
 * peer of another listed package that the command reaches at runtime.
 *
 * @module
 */

/** Commands in help order, mapped to the packages each one installs before it runs. */
export const FEATURE_PACKAGES = {
  projen: ["@clack/prompts"],
  opencode: ["@dbx-tools/opencode"],
  update: [],
  dev: ["@dbx-tools/dev"],
  appkit: ["@databricks/appkit", "@dbx-tools/appkit"],
  auth: ["@dbx-tools/auth"],
  brand: [
    "@databricks/appkit",
    "@dbx-tools/appkit",
    "@dbx-tools/appkit-generator",
    "@dbx-tools/appkit-web-search",
    "@dbx-tools/auth",
    "@dbx-tools/shared-generator",
    "yaml",
  ],
  tunnel: [
    "@dbx-tools/auth-gate",
    "@dbx-tools/email",
    "@dbx-tools/postgres",
    "@dbx-tools/shared-auth",
    "@dbx-tools/tunnel",
    "get-port",
    "http-proxy-3",
    "pg",
  ],
  "lakebase-proxy": [
    "@dbx-tools/auth",
    "@dbx-tools/cli-service",
    "@dbx-tools/databricks",
    "@dbx-tools/lakebase",
    "@dbx-tools/postgres",
    "pg",
  ],
  "auth-proxy": [
    "@dbx-tools/auth",
    "@dbx-tools/auth-fetch",
    "@dbx-tools/cli-service",
    "@dbx-tools/databricks",
  ],
  "model-gateway": [
    "@databricks/appkit",
    "@dbx-tools/appkit",
    "@dbx-tools/appkit-model-gateway",
    "@dbx-tools/auth",
    "@dbx-tools/auth-fetch",
    "@dbx-tools/cli-service",
    "@dbx-tools/databricks",
    "@dbx-tools/shared-model-gateway",
  ],
  genie: [
    "@databricks/appkit",
    "@dbx-tools/appkit",
    "@dbx-tools/appkit-model-gateway",
    "@dbx-tools/auth",
    "@dbx-tools/cli-service",
    "@dbx-tools/shared-model-gateway",
    "concurrently",
    "get-port",
    "smol-toml",
  ],
  graphiti: [
    "@dbx-tools/appkit-memory",
    "@dbx-tools/auth",
    "@dbx-tools/cli-service",
    "@dbx-tools/databricks",
    "@dbx-tools/shared-graphiti",
  ],
} as const satisfies Record<string, readonly string[]>;

/** Name of a `dbx` command and of the package set it installs. */
export type FeatureName = keyof typeof FEATURE_PACKAGES;
