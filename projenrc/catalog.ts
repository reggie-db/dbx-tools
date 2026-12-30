/** Workspace dependency catalog, pnpm overrides, and approved native builds. */

import type { AllowBuilds, Catalog } from "@dbx-tools/projen";

/** OpenCode packages installed together for the native coding capability. */
export const OPENCODE_VERSION = "2.4.5";

/** Loqkit and Pynect ship together from lfp-common. */
const LFP_COMMON_VERSION = "1.2.1";

/** Shared dependency versions exposed through the workspace catalog. */
export const CATALOG: Catalog = {
  "@chanx-js/client": "201.0.0",
  "@dbx-tools/dbx-model-catalog": "^0.8.1",
  "@dbx-tools/slides": "0.1.13",
  "@fontsource/dm-sans": "5.3.0",
  "@databricks/sdk-modelserving": "0.53.0",
  "@databricks/sdk-postgres": "0.52.0",
  "@types/json-schema": "^7",
  "@types/pg": "^8",
  "@types/semver": "^7.7.1",
  cheerio: "^1.2.0",
  fontkit: "3.0.0",
  concurrently: "^10.0.3",
  "fuse.js": "^7.4.2",
  "get-port": "^7.2.0",
  "eventsource-parser": "^4.1.3",
  marked: "^18.0.5",
  pg: "^8.22.0",
  loqkit: LFP_COMMON_VERSION,
  pynect: LFP_COMMON_VERSION,
  semver: "^7.7.3",
  sonner: "2.0.7",
  sharp: "^0.35.5",
  "smol-toml": "1.8.0",
  yaml: "^2.9.0",
  "@react-email/components": "^1.0.12",
  "@react-email/render": "^2.1.0",
  "@mastra/core": "1.86.0",
  "@mastra/ai-sdk": "1.12.1",
  "@mastra/express": "1.5.30",
  "@mastra/fastembed": "1.4.0",
  "@mastra/mcp": "2.12.0",
  "@modelcontextprotocol/core": "2.4.0",
  "@modelcontextprotocol/ext-apps": "2.0.3",
  "@mastra/memory": "1.41.3",
  "@mastra/observability": "1.24.3",
  "@mastra/otel-bridge": "1.6.2",
  "@mastra/pg": "1.38.0",
  "@mastra/isolated-vm": "0.1.4",
  "@mastra/quickjs": "0.1.6",
  "@pydantic/monty": "1.0.0",
  "@opentelemetry/api": "^1.9.1",
  "@opentelemetry/core": "2.11.0",
  "@opentelemetry/sdk-trace-base": "2.8.0",
  "@opentelemetry/sdk-trace-node": "2.8.0",
  "@opencode/ai": OPENCODE_VERSION,
  "@opencode/plugin": OPENCODE_VERSION,
  "@mlflow/core": "0.4.0",
  "generic-pool": "^3.9.0",
  "http-proxy-3": "^1.23.1",
  "jsonc-parser": "3.3.1",
  jose: "^6.2.12",
  socks: "^2.8.10",
  ssh2: "^1.17.0",
  "better-auth": "1.7.6",
  "@better-auth/core": "1.7.6",
  "@better-auth/passkey": "1.7.6",
  "@better-auth/kysely-adapter": "1.7.6",
  "@better-auth/utils": "0.4.2",
  "@better-fetch/fetch": "1.3.2",
  "@simplewebauthn/browser": "13.3.0",
  "@sparticuz/chromium": "147.0.2",
  "better-call": "1.4.0",
  cacheable: "2.5.0",
  "env-paths": "^4.0.0",
  keyv: "5.6.0",
  "keyv-file": "5.3.5",
  "tw-animate-css": "^1.4.0",
  "tw-shimmer": "^0.4.14",
  "lucide-react": "^0.554.0",
  "react-router-dom": "^7.6.2",
  "@tailwindcss/node": "^4.3.3",
  "@tailwindcss/typography": "^0.5.20",
  streamdown: "^2.5.0",
  "@mastra/client-js": "1.62.0",
  vitest: "3.2.4",
  "@tanstack/react-table": "^8.21.3",
  "@ai-sdk/anthropic": "^4.0.0",
  "@ai-sdk/open-responses": "^2.0.58",
  "@ai-sdk/openai-compatible": "^3.0.62",
  ai: "7.0.183",
  echarts: "^6.0.0",
  "echarts-for-react": "^3.0.2",
  prettier: "^3.9.4",
  shiki: "^3.0.0",
  "sql-formatter": "^15.6.9",
  systray2: "^2.1.4",
};

/**
 * Dependency overrides required for one compatible runtime graph.
 *
 * The workspace applies them, and the published CLI manifest carries them so lazy command
 * installs and service runtime installs resolve against the same pins.
 */
export const PNPM_OVERRIDES: Readonly<Record<string, string>> = {
  // accepts 1.3.9 requires negotiator ~0.6.5 before the corporate proxy exposes it.
  // Remove after 2026-12-15 once negotiator clears the seven-day window.
  "accepts@^1": "1.3.8",
  // The transitive 3.1057.0 release is unavailable from the corporate registry.
  "@aws-sdk/client-cognito-identity": "3.1090.0",
  "@opentelemetry/api": "1.9.1",
  "@opentelemetry/semantic-conventions": "1.43.0",
  "@ai-sdk/provider": "4.0.39",
};

/** Install-script builds that cannot remain disabled, merged over the engine defaults. */
export const ALLOW_BUILDS: AllowBuilds = {
  "isolated-vm": true,
};
