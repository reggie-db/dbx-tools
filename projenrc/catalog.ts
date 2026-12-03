/** Workspace dependency catalog, pnpm overrides, and approved native builds. */

import { projectJs } from "@dbx-tools/projen";

/** Shared dependency versions exposed through the workspace catalog. */
export const CATALOG = {
  "@dbx-tools/dbx-model-catalog": "^0.1.9",
  "@databricks/sdk-modelserving": "0.53.0",
  "@types/json-schema": "^7",
  "@types/pg": "^8",
  "@types/semver": "^7.7.1",
  "@huggingface/hub": "2.17.5",
  cheerio: "^1.2.0",
  concurrently: "^10.0.3",
  "fuse.js": "^7.4.2",
  "eventsource-parser": "^4.1.3",
  hyparquet: "1.31.5",
  marked: "^18.0.5",
  pg: "^8.22.0",
  semver: "^7.7.3",
  sharp: "^0.35.5",
  "smol-toml": "1.8.0",
  yaml: "^2.9.0",
  "@react-email/components": "^1.0.12",
  "@react-email/render": "^2.1.0",
  "@mastra/core": "1.86.0",
  "@mastra/ai-sdk": "1.12.1",
  "@mastra/express": "1.5.30",
  "@mastra/fastembed": "1.4.0",
  "@mastra/mcp": "2.11.0",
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
  "@mlflow/core": "0.4.0",
  "generic-pool": "^3.9.0",
  "http-proxy-3": "^1.23.1",
  socks: "^2.8.10",
  ssh2: "^1.17.0",
  ws: "^8.21.0",
  "better-auth": "1.7.6",
  "@better-auth/passkey": "1.7.6",
  "@simplewebauthn/browser": "13.3.0",
  "better-call": "1.4.0",
  cacheable: "2.5.0",
  "env-paths": "^4.0.0",
  keyv: "5.6.0",
  "keyv-file": "5.3.5",
  "tw-animate-css": "^1.4.0",
  "lucide-react": "^0.554.0",
  "react-router-dom": "^7.6.2",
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
  shiki: "^3.0.0",
  "sql-formatter": "^15.6.9",
  systray2: "^2.1.4",
} satisfies Record<string, string>;

/** pnpm dependency overrides required for one compatible runtime graph. */
export const PNPM_OVERRIDES = {
  "@opentelemetry/api": "1.9.1",
  "@ai-sdk/provider": "4.0.39",
} satisfies Record<string, string>;

/** Apply approved install-script builds that cannot remain disabled. */
export function configureCatalog(project: projectJs.DBXToolsNodeProject): void {
  project.pnpmWorkspace.allowBuild("isolated-vm");
}
