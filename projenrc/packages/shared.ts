/** Shared browser-safe workspace package declarations. */

import type { PackageSpec } from "../package-spec.ts";

/** Shared package dependency and metadata specifications. */
export const SHARED_PACKAGE_SPECS = [
  {
    identifier: "shared-slides",
    tag: "shared",
    description: "Browser-safe iframe and deck-list contracts for an external slides host",
    catalogDeps: ["@dbx-tools/slides", "zod"],
  },
  {
    identifier: "shared-core",
    tag: "shared",
    description: "Browser-safe utility foundation for dbx-tools packages",
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-generator",
    tag: "shared",
    description: "Browser-safe contracts and clients for AppKit generator workflows",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["eventsource-parser", "zod"],
  },
  {
    identifier: "shared-appkit",
    tag: "shared",
    description: "Browser-safe contracts for dbx-tools AppKit plugins and development diagnostics",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-auth",
    tag: "shared",
    description: "Browser-safe passwordless and Databricks authentication schemas and types",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["zod"],
    optionalCatalogPeers: ["@better-auth/passkey", "@simplewebauthn/browser", "better-auth"],
  },
  {
    identifier: "shared-lakebox",
    tag: "shared",
    description:
      "Browser-safe contracts for the app Lakebox, user services, commands, metrics, and routes",
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-model",
    tag: "shared",
    description: "Browser-safe model selection contract and classifier",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["@dbx-tools/dbx-model-catalog", "zod"],
  },
  {
    identifier: "shared-model-gateway",
    tag: "shared",
    description: "Browser-safe model-gateway schemas and model discovery client",
    workspaceDeps: ["shared-core", "shared-model"],
    catalogDeps: ["@dbx-tools/dbx-model-catalog", "zod"],
  },
  {
    identifier: "shared-graphiti",
    tag: "shared",
    description: "Browser-safe Graphiti options, defaults, and runtime configuration",
    workspaceDeps: ["shared-core", "shared-model-gateway"],
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-fs",
    tag: "shared",
    description: "Browser-safe filesystem contract and abstract base for rooted storage backends",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-email",
    tag: "shared",
    description: "Browser-safe email sending schemas and inferred types",
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-email-template",
    tag: "shared",
    description:
      "Universal React Email presentation shared by dbx-tools server and browser surfaces",
    workspaceDeps: ["shared-core"],
    // react-email/components pins @react-email/render 2.0.6, but posthog-node (from
    // @mastra/core) has an optional peer on ^2.1.0. This direct dependency takes the
    // top-level slot in an npm tree and leaves the pinned copy nested.
    catalogDeps: ["@react-email/components", "@react-email/render", "react", "zod"],
    devCatalogDeps: ["@types/react"],
  },
  {
    identifier: "shared-search",
    tag: "shared",
    description:
      "Browser-safe schemas and extension types for AppKit-compatible AI Search providers",
    catalogDeps: ["zod"],
  },
  {
    identifier: "shared-mastra",
    tag: "shared",
    description: "Browser-safe contracts for the AppKit Mastra plugin",
    workspaceDeps: ["shared-core", "shared-genie", "shared-model", "shared-model-gateway"],
    catalogDeps: ["@dbx-tools/dbx-model-catalog", "zod"],
  },
  {
    identifier: "shared-genie",
    tag: "shared",
    description: "Browser-safe Genie schemas, event vocabulary, and snapshot diff helpers",
    workspaceDeps: ["shared-core"],
    catalogDeps: ["zod"],
    devCatalogDeps: ["@databricks/sdk-experimental"],
    codegenInputs: ["node_modules/@databricks/sdk-experimental/dist/apis/dashboards/model.d.ts"],
  },
] satisfies readonly PackageSpec[];
