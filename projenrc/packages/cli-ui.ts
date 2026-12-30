/** CLI, React UI, and demo workspace package declarations. */

import { bunWorkflow, projectJs } from "@dbx-tools/projen";

import { PNPM_OVERRIDES } from "../catalog.ts";
import { SCOPE } from "../constants.ts";
import type { PackageSpec } from "../package-spec.ts";
import { FEATURE_PACKAGES } from "@dbx-tools/cli/features";

const DOM_TEST_DEPENDENCY = "happy-dom@^21.0.4";
// Runtime for the optional peers of @dbx-tools/shared-auth/browser, pinned as one set.
// passkey accepts any core ^1.7.6, and npm picks a newer core whose better-call peer
// conflicts with passkey's exact pins. The utils, fetch, and better-call pins keep Bun
// from installing a second core beside a mismatched top-level utils.
const BROWSER_AUTH_DEPS = [
  "@better-auth/core",
  "@better-auth/passkey",
  "@better-auth/utils",
  "@better-fetch/fetch",
  "@simplewebauthn/browser",
  "better-auth",
  "better-call",
] as const;
const CLI_BINS: Readonly<Record<string, string>> = {
  [SCOPE]: "./bin/dbx-tools.ts",
  dbx: "./bin/dbx-tools.ts",
  "dbx-auth-proxy": "./bin/dbx-auth-proxy.ts",
  "dbx-genie": "./bin/dbx-genie.ts",
  "dbx-graphiti": "./bin/dbx-graphiti.ts",
  "dbx-lakebase-proxy": "./bin/dbx-lakebase-proxy.ts",
  "dbx-model-gateway": "./bin/dbx-model-gateway.ts",
};
const FEATURE_PEERS = [...new Set(Object.values(FEATURE_PACKAGES).flat())].sort();
const WORKSPACE_PREFIX = `@${SCOPE}/`;

/** CLI, UI, and demo package dependency and metadata specifications. */
export const CLI_UI_PACKAGE_SPECS: readonly PackageSpec[] = [
  {
    identifier: "ui-slides",
    tag: "ui",
    description: "Responsive iframe host and host-owned deck picker for external slides",
    devDeps: [DOM_TEST_DEPENDENCY],
    workspaceDeps: ["shared-slides", "ui"],
    catalogDeps: ["@databricks/appkit-ui", "@dbx-tools/slides", "lucide-react", "sonner"],
  },
  {
    identifier: "cli-args",
    tag: "cli",
    description: "Commander argument generation from Zod object schemas for dbx-tools CLIs",
    workspaceDeps: ["core", "shared-core"],
  },
  {
    identifier: "cli-service",
    tag: "cli",
    description:
      "Cross-platform service lifecycle, uv Python runtimes, and system tray menus for CLIs",
    workspaceDeps: ["cli-args", "core", "shared-core"],
    catalogDeps: ["systray2"],
    optionalWorkspacePeers: ["auth", "databricks"],
    optionalPeers: [`bun@${bunWorkflow.BUN_VERSION}`],
    includes: ["bin/**/*.ts"],
  },
  {
    identifier: "cli",
    tag: "cli",
    description:
      "The dbx CLI for workspace lifecycle, AppKit environment, Databricks OAuth, and gated tunnels",
    workspaceDeps: ["cli-args", "core", "shared-core"],
    catalogDeps: ["commander", "semver", "zod"],
    deps: ["@antfu/install-pkg@^2.1.0", "clean-stack@^3.0.1"],
    optionalWorkspacePeers: FEATURE_PEERS.filter((name) => name.startsWith(WORKSPACE_PREFIX)).map(
      (name) => name.slice(WORKSPACE_PREFIX.length),
    ),
    optionalCatalogPeers: FEATURE_PEERS.filter((name) => !name.startsWith(WORKSPACE_PREFIX)),
    devWorkspaceDeps: ["shared-auth"],
    devCatalogDeps: ["@types/semver"],
    devDeps: [`@types/bun@${bunWorkflow.BUN_VERSION}`],
    bins: CLI_BINS,
    configure: (project) => {
      projectJs.applyCompilerOptions(project, { types: ["node", "bun"] });
      // The lazy installer resolves command packages in this manifest's own project.
      project.package.addField("overrides", PNPM_OVERRIDES);
    },
  },
  {
    identifier: "ui",
    devDeps: [DOM_TEST_DEPENDENCY],
    tag: "ui",
    description:
      "AppKit React foundation with branding, authentication, data tables, email, and search surfaces",
    workspaceDeps: [
      "shared-appkit",
      "shared-auth",
      "shared-core",
      "shared-email",
      "shared-email-template",
      "shared-fs",
      "shared-search",
    ],
    catalogDeps: [
      ...BROWSER_AUTH_DEPS,
      "@databricks/appkit-ui",
      "@tanstack/react-table",
      "lucide-react",
      "shiki",
      "tailwindcss",
      "streamdown",
      "zod",
    ],
    exports: {
      "./branding/assets/icon-light.svg": "./src/branding/generated/icon-light.svg",
      "./branding/assets/icon-dark.svg": "./src/branding/generated/icon-dark.svg",
      "./branding/assets/logo-light.svg": "./src/branding/generated/logo-light.svg",
      "./branding/assets/logo-dark.svg": "./src/branding/generated/logo-dark.svg",
    },
  },
  {
    identifier: "ui-mastra",
    devDeps: [DOM_TEST_DEPENDENCY],
    tag: "ui",
    description: "React chat UI for the AppKit-Mastra plugin",
    workspaceDeps: [
      "shared-auth",
      "shared-core",
      "shared-fs",
      "shared-mastra",
      "shared-genie",
      "shared-model",
      "shared-model-gateway",
      "ui",
    ],
    catalogDeps: [
      "@databricks/appkit-ui",
      "@mastra/client-js",
      "@mastra/core",
      "@modelcontextprotocol/ext-apps",
      "@tailwindcss/typography",
      "@tanstack/react-table",
      "ai",
      "echarts",
      "echarts-for-react",
      "lucide-react",
      "marked",
      "prettier",
      "sql-formatter",
      "streamdown",
      "zod",
    ],
    devWorkspaceDeps: ["projen"],
    devCatalogDeps: ["@tailwindcss/node"],
    optionalCatalogPeers: ["react-router-dom"],
  },
  {
    identifier: "ui-lakebox",
    tag: "ui",
    description: "React controls for the app Lakebox, user services, and metrics",
    workspaceDeps: ["shared-core", "shared-lakebox", "ui"],
    catalogDeps: ["@databricks/appkit-ui", "eventsource-parser", "lucide-react"],
    devDeps: [DOM_TEST_DEPENDENCY],
  },
  {
    identifier: "demo",
    path: "packages/demo",
    // Root deployment scripts read the agent identifiers the demo registers.
    exports: { "./shared/agent-ids.ts": "./shared/agent-ids.ts" },
    workspaceDeps: [
      "appkit",
      "appkit-generator",
      "appkit-lakebox",
      "appkit-mastra",
      "appkit-memory",
      "appkit-slides",
      "appkit-tunnel",
      "appkit-web-search",
      "core",
      "databricks",
      "email",
      "fs",
      "postgres",
      "search",
      "shared-auth",
      "shared-core",
      "shared-email-template",
      "shared-fs",
      "shared-generator",
      "shared-mastra",
      "shared-search",
      "shared-slides",
      "ui",
      "ui-lakebox",
      "ui-mastra",
      "ui-slides",
      "tunnel",
    ],
    catalogDeps: [
      "@dbx-tools/slides",
      ...BROWSER_AUTH_DEPS,
      "@mastra/core",
      // Runs the agents' Code Mode programs; an optional peer, so the deployed app must name it.
      "@mastra/quickjs",
      "@mlflow/core",
      "@sparticuz/chromium",
      "lucide-react",
      "react-router-dom",
      "sharp",
      "tw-shimmer",
      "zod",
    ],
  },
] satisfies readonly PackageSpec[];
