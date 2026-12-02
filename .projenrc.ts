/**
 * `DBXToolsNodeProject` discovers source packages under `packages/js` and owns
 * one AppKit application at `packages/demo`. The published CLI at
 * `packages/js/cli/dbx-tools` resolves
 * to `@dbx-tools/cli`; the self-synthesizing `@dbx-tools/projen` engine lives in
 * `projen/` and joins the Bun workspace through `extraWorkspaceMembers`.
 *
 * The runnable sample app lives under `packages/demo/` and is synthesized as
 * part of this workspace alongside the published packages it consumes.
 *
 * Per-package tweaks are MIXINS applied with `project.applyToProjects(root, {...},
 * cb)` (constructs-native, across the subtree; the built-in tag mixins already ran
 * during construction). `synth()` is called manually because this repo adds a thin
 * `dbx-tools` root task first (see below); a normal consumer constructs,
 * `applyToProjects`es, synths.
 */
import { execFileSync } from "node:child_process";
import { resolve } from "node:path";
import { GitIgnore } from "@dbx-tools/path";
import { bunWorkflow, project, projectJs, projectPy, release } from "@dbx-tools/projen";
import { dedent } from "@dbx-tools/shared-core";
import { Component, github, javascript, YamlFile } from "projen";

const SCOPE = "dbx-tools";
const DOCS_BUILD_ROOT = ".docs-build";
const PYTHON_ROOT = "packages/py";
const GRAPHITI_UPSTREAM_RELEASE = {
  version: "0.30.2",
  tag: "v0.30.2",
  tagCommit: "eaa4128681bc53487138a4bbc22d58336ebe70d2",
  syncCommit: "ba4a9cb32495b6864160616f8dfa2b898f4a500c",
  mcpRequirement: ">=2,<3",
} as const;

if (GRAPHITI_UPSTREAM_RELEASE.tag !== `v${GRAPHITI_UPSTREAM_RELEASE.version}`) {
  throw new Error("Graphiti upstream tag must match the graphiti-core version");
}

/** Copy canonical branding into published package trees after synthesis. */
class BrandPackageAssets extends Component {
  /** Refresh package-local brand copies after generated manifests are available. */
  public override postSynthesize(): void {
    execFileSync("bun", [resolve(this.project.outdir, "branding/generate-package-assets.mjs")], {
      stdio: "inherit",
    });
  }
}

/** Indent a readable Python template to its source nesting level. */
const pythonBlock = (indentation: number, source: string): string => {
  const padding = " ".repeat(indentation);
  return dedent(source)
    .split("\n")
    .map((line) => (line ? `${padding}${line}` : line))
    .join("\n");
};

/** Read scanner exclusions from Projen's final generated .gitignore. */
const slopDetectorIgnorePatterns = (outdir: string): string[] => {
  const gitignore = new GitIgnore(outdir);
  gitignore.refreshPathSync(".gitignore");
  return [
    ...new Set(
      [
        ...gitignore
          .positivePatterns(".gitignore")
          .map((line) => line.replace(/^\//, ""))
          .map((line) => (line.endsWith("/") ? `${line}**` : line)),
        "**/_generated/**",
        "packages/py/graphiti/src/dbx_tools/graphiti/postgraph/**",
      ],
    ),
  ];
};

// ---------------------------------------------------------------------------
// Root construction
// ---------------------------------------------------------------------------
const root = new projectJs.DBXToolsNodeProject({
  name: `@${SCOPE}/root`,
  scope: SCOPE,
  packageRoots: ["packages/js"],
  appRoot: "packages/demo",
  appBundle: false,
  resolvePackageOptions: (pkg, defaults) => {
    if (pkg.memberPath === "packages/js/cli/dbx-tools") {
      return { ...defaults, name: `@${SCOPE}/cli` };
    }
    if (pkg.memberPath === "packages/js/ui/appkit") {
      return { ...defaults, name: `@${SCOPE}/ui` };
    }
    if (pkg.memberPath === "packages/demo") {
      return { ...defaults, name: `@${SCOPE}/demo`, publishable: false };
    }
    return defaults;
  },
  // Shared dependency versions are known at construction and belong to the
  // native workspace catalog.
  catalog: {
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
    "@modelcontextprotocol/sdk": "^1.29.0",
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
    "ssh2": "^1.17.0",
    "ws": "^8.21.0",
    "better-auth": "1.7.6",
    "@better-auth/passkey": "1.7.6",
    "@simplewebauthn/browser": "13.3.0",
    "better-call": "1.4.0",
    "cacheable": "2.5.0",
    "env-paths": "^4.0.0",
    "keyv": "5.6.0",
    "keyv-file": "5.3.5",
    "tw-animate-css": "^1.4.0",
    "lucide-react": "^0.554.0",
    "react-router-dom": "^7.6.2",
    "streamdown": "^2.5.0",
    "@mastra/client-js": "1.62.0",
    "vitest": "3.2.4",
    "@tanstack/react-table": "^8.21.3",
    "@ai-sdk/anthropic": "^4.0.0",
    "@ai-sdk/open-responses": "^2.0.58",
    "@ai-sdk/openai-compatible": "^3.0.62",
    "ai": "7.0.183",
    "echarts": "^6.0.0",
    "echarts-for-react": "^3.0.2",
    "shiki": "^3.0.0",
    "sql-formatter": "^15.6.9",
    "systray2": "^2.1.4",
  },
  pnpmOptions: {
    workspaceYamlOptions: {
      overrides: {
        // Keep one physical API copy so Mastra and AppKit share the same tracer
        // provider rather than observing separate global registrations.
        "@opentelemetry/api": "1.9.1",
        // Mastra 1.79 bundles provider 4.0.29. Provider 4.0.32 widened the V4
        // finish-reason union, so newer providers no longer satisfy its types.
        "@ai-sdk/provider": "4.0.39",
      },
    },
  },
  github: true,
  githubOptions: { mergify: false, pullRequestLint: false },
  autoMerge: false,
  buildWorkflow: false,
  releaseDocs: {
    siteUrl: "https://docs.dbx.tools",
    base: "/",
    prepareSteps: [
      {
        name: "Setup Node.js",
        uses: github.ActionRefs.ACTIONS_SETUP_NODE,
        with: { "node-version": release.NODE_VERSION },
      },
      { name: "Configure Pages", uses: "actions/configure-pages@v5" },
      { name: "Generate docs from READMEs", run: "bun docs/scripts/sync-readmes.mjs" },
      {
        name: "Install docs dependencies",
        run: `bun install --cwd ${DOCS_BUILD_ROOT}/site`,
      },
    ],
    buildSteps: [
      {
        name: "Generate API docs",
        run: "bun docs/scripts/generate-api-docs.mjs",
      },
      {
        name: "Check generated Markdown links",
        run: "bun docs/scripts/check-generated-links.mjs",
      },
      {
        name: "Check generated titles",
        run: "bun docs/scripts/check-generated-titles.mjs",
      },
      { name: "Build docs", run: `bun run --cwd ${DOCS_BUILD_ROOT}/site build` },
      {
        name: "Check generated links",
        run: `bun run --cwd ${DOCS_BUILD_ROOT}/site check-links`,
      },
    ],
    artifactPath: `${DOCS_BUILD_ROOT}/dist`,
  },
  releasePythonRoot: PYTHON_ROOT,
  releaseValidationTasks: ["test", "docs:check-source", "docs:check-readmes"],
  // `projen/` synthesizes ITSELF (avoiding a dogfooding cycle) so it is not a
  // root subproject, but it IS a member of the single bun workspace - listed here
  // so bun links it + its `workspace:*` sibling deps from local source.
  extraWorkspaceMembers: ["projen"],
  // Changes to generator ownership and shared branding need a full synthesis.
  // Ordinary package source edits are handled by the focused sync watcher.
  syncResynthPaths: ["branding/brand.yaml", "branding/assets", "projen/src"],
  // `@dbx-tools/projen` (the engine) lives in `projen/`, a member of the single bun
  // workspace, so it links from source via `workspace:*`. `.projenrc.ts` imports it
  // by source path either way.
  devDeps: [
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/cli-args@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/path@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/projen@workspace:*",
    "commander@catalog:",
    "marked@catalog:",
    "whatwg-url@14.2.0",
    "yaml@catalog:",
    // shared-core's public brand namespace is Zod-backed and is loaded while
    // this projen definition evaluates through the workspace dependency.
    "zod@catalog:",
  ],
});

const eslintTask = javascript.Eslint.of(root)!.eslintTask;
eslintTask.reset();
for (const paths of [
  ["packages/js/shared", "packages/js/cli"],
  ["packages/js/node"],
  ["packages/js/ui", "packages/demo", "projen"],
]) {
  eslintTask.exec(
    `eslint --ext .ts,.tsx --no-error-on-unmatched-pattern ${paths.join(" ")}`,
    { receiveArgs: true },
  );
}

const sourceDocs = root.addTask("docs:check-source", {
  description: "Reject new undocumented public TypeScript exports",
});
sourceDocs.exec("bun docs/scripts/check-source-docs.mjs");

const readmeDocs = root.addTask("docs:check-readmes", {
  description: "Validate and generate documentation from package READMEs",
});
readmeDocs.exec("bun docs/scripts/sync-cli-readmes.mjs --check");
readmeDocs.exec("bun docs/scripts/sync-readmes.mjs");
readmeDocs.exec("bun docs/scripts/check-generated-links.mjs --allow-api-stubs");
readmeDocs.exec("bun docs/scripts/generate-agent-skill.mjs --check");
root.tasks.tryFind("bump")?.exec("bun docs/scripts/generate-agent-skill.mjs");

const linkDocs = root.addTask("docs:link-check", {
  description: "Validate generated Markdown routes and fragments without building HTML",
});
linkDocs.exec("bun docs/scripts/sync-readmes.mjs");
linkDocs.exec("bun docs/scripts/check-generated-links.mjs --allow-api-stubs");

root.addTask("docs:cli", {
  description: "Update package README command references from their CLI parsers",
  exec: "bun docs/scripts/sync-cli-readmes.mjs",
});

root.addTask("ui:bundle-sizes", {
  description: "Report focused auth, email, and search browser bundle sizes",
  exec: "bun projen/tasks/ui-bundle-sizes.ts",
});
root.addTask("shared-core:usage", {
  description: "Report shared-core runtime export usage by caller kind",
  exec: "bun projen/tasks/shared-core-usage.ts",
});

// ---------------------------------------------------------------------------
// Lockfiles
// ---------------------------------------------------------------------------
// The root `bun.lock` is committed so CI installs with `--frozen-lockfile`. The
// generated `bun-lockfile` task runs after every install and as `postinstall`;
// it detects the active npm registry and, when that is not public npm, rewrites
// every tarball URL under it so the committed lockfile never names a private
// mirror. Python `uv.lock` files stay untracked. Verify before committing:
//   bun run bun-lockfile -- --check

// ---------------------------------------------------------------------------
// Generated dot-directories
// ---------------------------------------------------------------------------
// The dot-directories this repo generates are named individually rather than
// covered by a blanket `**/.*`, which would also exclude the DIRECTORIES holding
// generated files and silently void every `!` negation projen emits for them.
// Whole directories, since nothing inside any of them is ever committed.
root.gitignore.addPatterns(
  ".codex/",
  ".docs-build/",
  ".astro/",
  ".home/",
  ".kanna/",
  "test-results/",
  "**/.logs/",
);

// Generated brand packages and design experiments stay local.
root.gitignore.addPatterns(
  "/branding/*/",
  "!/branding/assets/",
  "/branding/brand-package.json",
  "/branding/references/",
);

// ---------------------------------------------------------------------------
// Per-package dependency rules (selected by package name + tag)
// ---------------------------------------------------------------------------

// Shared foundation

// shared-core: the dependency-light, browser-safe base every package builds on.
// Its logger uses only platform console/stderr surfaces so browser bundlers do
// not retain optional bare imports that consumers must install themselves.
project.applyToProjects(root, { identifierName: "shared-core", tags: "shared" }, (p) => {
  p.package.addField("description", "Browser-safe utility foundation for dbx-tools packages");
  p.addDeps("zod@catalog:");
});

// shared-generator: browser-safe contracts and streaming clients for the
// AppKit generator plugin and its Mastra workflows.
project.applyToProjects(root, { identifierName: "shared-generator", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe contracts and clients for AppKit generator workflows",
  );
  p.addDeps(
    "@dbx-tools/shared-core@workspace:*",
    "eventsource-parser@catalog:",
    "zod@catalog:",
  );
});

// Node packages

// node-core: the Node-only half of the shared runtime (exec + project +
// layered config). Lives under packages/js/node/, so the `node` tag auto-applies
// (node types + ES2022 lib, no DOM). shared-core stays browser-safe; anything
// needing child_process / fs / process depends on node-core instead. zod is here
// for `config.ts`, which validates `databricks bundle validate` output.
// `dependency-resolver.ts` turns a parsed package.json into registry
// specifiers from HTTP packuments, without writing the caller's project or
// running an installer.
// shared-core is listed in the explicit source-dependent rule above. YAML
// belongs here because `config.ts` owns both
// bundle and app.yaml config-source parsing.
project.applyToProjects(root, { identifierName: "core", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Node helpers for layered configuration, binary installation, process execution, locking, project discovery, and npm dependency resolution",
  );
  p.addDeps(
    "@dbx-tools/shared-core@workspace:*",
    "extract-zip@^2.0.1",
    "proper-lockfile@^4.1.2",
    "semver@catalog:",
    "tar@^7.5.22",
    "yaml@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps("@types/proper-lockfile@^4.1.4", "@types/semver@catalog:");
});

// node-cache: AppKit-independent memory-first Cacheable/Keyv composition with
// ordered persistence levels, write-behind draining, and project-scoped disk.
project.applyToProjects(root, { identifierName: "cache", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Memory-first Cacheable and Keyv storage with project-scoped persistence and tracked write-behind",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "cacheable@catalog:",
    "env-paths@catalog:",
    "keyv@catalog:",
    "keyv-file@catalog:",
  );
  p.addDevDeps("vitest@catalog:");
});

// node-auth: dependency-light Databricks authentication lifecycle. The
// package uses only platform APIs plus node-core's portable file-lock lease so
// CLI and Node consumers can reuse the same engine without an SDK dependency.
project.applyToProjects(root, { identifierName: "auth", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Databricks profile resolution and token or authentication-header production for Node.js and Bun",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "ini@^6.0.0",
    "oauth4webapi@^3.8.8",
    "zod@catalog:",
  );
  p.addDevDeps("@types/ini@^4.1.1");
});

// node-appkit: the base for Node-side AppKit helpers. The Databricks SDK client
// and cancellation boundary live in node-databricks; AppKit keeps only its own
// runtime, execution-context, plugin, and lifecycle behavior.
project.applyToProjects(root, { identifierName: "appkit", tags: "node" }, (p) => {
  p.package.addField("description", "Node-side helpers for Databricks AppKit applications");
  p.addDeps(
    "@dbx-tools/cache@workspace:*",
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/lakebase@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/shared-appkit@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-fs@workspace:*",
    "@opentelemetry/api@catalog:",
    "@opentelemetry/sdk-trace-base@catalog:",
    "zod@catalog:",
  );
  projectJs.addOptionalPeer(p, "@databricks/appkit@catalog:");
  p.addDevDeps(
    "@dbx-tools/projen@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@types/json-schema@catalog:",
    "vitest@catalog:",
  );
  p.testTask.reset(
    "bun test test --pass-with-no-tests --path-ignore-patterns=test/native-lifecycle.test.ts --path-ignore-patterns=test/plugin-registry.test.ts --path-ignore-patterns=test/debug-capture.test.ts",
  );
  p.testTask.exec(
    "bunx vitest run test/native-lifecycle.test.ts test/plugin-registry.test.ts test/debug-capture.test.ts",
  );
});

// AppKit durable-memory tools with Databricks-first routing and lazy Graphiti fallback.
project.applyToProjects(root, { identifierName: "appkit-memory", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "AppKit durable memory tools with Databricks managed memory and lazy Graphiti fallback",
  );
  p.addDeps(
    "@databricks/appkit@catalog:",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/cache@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-graphiti@workspace:*",
    "semver@catalog:",
    "zod@catalog:",
  );
  projectJs.addOptionalPeer(p, "@dbx-tools/appkit-mastra@workspace:*");
  p.addDevDeps("@types/json-schema@catalog:", "vitest@catalog:");
  projectJs.applyIncludes(p, "smoke/**/*.ts");
});

// Low-level Databricks Lakebox transport: the lakebox REST surface, verified
// SSH sessions over pooled native OpenSSH ControlMaster and ssh2 resources, and
// deterministic user hashing and service-port derivation. No AppKit, Mastra,
// React, or Lakebase dependency.
project.applyToProjects(root, { identifierName: "lakebox", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Databricks Lakebox REST, pooled SSH transport, and deterministic user routing",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-lakebox@workspace:*",
    "generic-pool@catalog:",
    "socks@catalog:",
    "ssh2@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps("@types/ssh2@^1", "vitest@catalog:");
});

// AppKit integration for the single lazily created app Lakebox: per-user
// accounts, direct-crun services, deterministic routes, metrics, agent tools,
// persistent resource identity, and the Mastra workspace sandbox adapter.
project.applyToProjects(root, { identifierName: "appkit-lakebox", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "AppKit plugin, user services, routes, metrics, and Mastra tools for one app Lakebox",
  );
  p.addDeps(
    "@databricks/appkit@catalog:",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/appkit-mastra@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/lakebox@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-lakebox@workspace:*",
    "@dbx-tools/ui@workspace:*",
    "@mastra/core@catalog:",
    "http-proxy-3@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps(
    "@dbx-tools/auth@workspace:*",
    "@types/express@catalog:",
    "@types/json-schema@catalog:",
    "express@catalog:",
    "vitest@catalog:",
  );
  projectJs.addPackageFiles(p, "skills");
  projectJs.addPackageFiles(p, "scripts");
});

// node-genie: the server-side Genie driver (live chat + space metadata).
// Consumes the browser-safe shared-genie contracts, AppKit's request-scoped
// modular client, and node-databricks for SDK cancellation.
project.applyToProjects(root, { identifierName: "genie", tags: "node" }, (p) => {
  p.package.addField("description", "Server-side Databricks Genie chat drivers");
  p.addDeps(
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-genie@workspace:*",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@databricks/appkit@catalog:",
    "eventsource-parser@catalog:",
  );
  // Sharp owns the native libvips resize and unsharp-mask pipeline. Keep it as
  // an optional peer because its platform binaries are large; the runtime
  // detects its absence and serves the validated upstream PNG unchanged.
  projectJs.addOptionalPeer(p, "sharp@catalog:");
});

// node-model: the server-side model resolver (cached Model Serving listing +
// fuzzy name resolution, workspace-aware selection, offline fallback floor).
// Consumes the browser-safe shared-model classifier + node-appkit's AppKit
// glue.
project.applyToProjects(root, { identifierName: "model", tags: "node" }, (p) => {
  p.package.addField("description", "Workspace-aware Databricks Model Serving selection");
  p.addDeps(
    "@dbx-tools/dbx-model-catalog@catalog:",
    "@dbx-tools/cache@workspace:*",
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@databricks/sdk-modelserving@catalog:",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/appkit@workspace:*",
    "@databricks/appkit@catalog:",
    "fuse.js@catalog:",
  );
});

// node-model-protocol: AI SDK provider construction plus protocol-level request,
// response, and Databricks serving-wire transforms shared by Mastra and the
// model gateway. HTTP routing, AppKit context, and auth orchestration stay with
// the consuming packages.
project.applyToProjects(root, { identifierName: "model-protocol", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Vercel AI SDK providers and model protocol transforms for Databricks serving",
  );
  p.addDeps(
    "@ai-sdk/anthropic@catalog:",
    "@ai-sdk/open-responses@catalog:",
    "@ai-sdk/openai-compatible@catalog:",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "ai@catalog:",
  );
  p.addDevDeps("@types/json-schema@catalog:", "vitest@catalog:");
});

// node-lakebase: Node-native Lakebase address parsing, workspace discovery,
// and short-lived database credentials shared by AppKit and the local proxy.
project.applyToProjects(root, { identifierName: "lakebase", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Node-native Lakebase address parsing, resource discovery, and database credentials",
  );
  p.addDeps(
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "zod@catalog:",
  );
});

// node-databricks: auth-backed legacy SDK construction, cancellation, workspace
// URL/id resolution, cloud provider/region detection, filesystem access, and
// network utilities. It accepts external host/auth providers through the SDK's
// public CredentialProvider hook without depending on AppKit.
project.applyToProjects(root, { identifierName: "databricks", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Databricks workspace, filesystem, cloud, and network utilities",
  );
  p.addDeps(
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/cli-service@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-fs@workspace:*",
    "@databricks/sdk-experimental@catalog:",
  );
  p.addDevDeps("@dbx-tools/shared-auth@workspace:*", "vitest@catalog:");
});

// node-databricks-zerobus: Zerobus streaming-ingest helpers. Uses the Zerobus
// SDK directly (no AppKit); resolves the region-aware endpoint via
// node-databricks (workspace URL/id + cloud location).
project.applyToProjects(root, { identifierName: "databricks-zerobus", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Region-aware Zerobus ingest helpers for Databricks workspaces",
  );
  p.addDeps(
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@databricks/zerobus-ingest-sdk@^1.1.0",
  );
});

// node-email: server-side email add-on - SMTP transport (nodemailer) / local
// outbox, React Email rendering, on-behalf-of sender
// derivation, the approval-gated `send_email` Mastra tool, and the AppKit
// `email` plugin. Consumes the browser-safe shared-email contract. AppKit +
// Mastra are runtime deps.
project.applyToProjects(root, { identifierName: "email", tags: "node" }, (p) => {
  p.package.addField("description", "Server-side email runtime, agent tools, and AppKit plugin");
  p.addDeps(
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-email@workspace:*",
    "@dbx-tools/shared-email-template@workspace:*",
    "@databricks/appkit@catalog:",
    "@mastra/core@catalog:",
    "@react-email/render@catalog:",
    "nodemailer@^7.0.13",
    "react@catalog:",
    "react-dom@catalog:",
    "sharp@catalog:",
  );
  p.addDevDeps("@types/nodemailer@^7", "@types/express@catalog:", "@types/json-schema@catalog:");
});

// node-appkit-web-search: server-side web-search add-on. `web_search` runs on
// the Databricks Model Serving native web-search tool (the model searches the
// web server-side and answers), resolving its OWN web-search-capable model
// (Gemini/GPT, via node-model's fuzzy selector) independently of the agent's
// chat model; `web_fetch` reads a page via got-scraping (Databricks has no
// page-fetch equivalent). Ships a per-provider tool-spec map, an optional
// allowed-URL glob allow-list (node-path `match`; filters citations / blocks
// fetches), per-tool approval gating, and the AppKit `web-search` plugin
// exposing both Mastra tools. Mirrors the node-email add-on's shape.
project.applyToProjects(root, { identifierName: "appkit-web-search", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Server-side web search runtime, Mastra tools, and AppKit plugin",
  );
  p.addDeps(
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/path@workspace:*",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@databricks/appkit@catalog:",
    "@mastra/core@catalog:",
    "cheerio@catalog:",
    "entities@^4.5.0",
    "got-scraping@^4.2.1",
    "html-to-text@^9.0.5",
    "eventsource-parser@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps("@types/express@catalog:", "@types/html-to-text@^9", "@types/json-schema@catalog:");
});

// node-appkit-generator: reusable brand, KPI, synthetic-data, dashboard, and
// Genie operations composed through a Mastra workflow.
project.applyToProjects(root, { identifierName: "appkit-generator", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "AppKit tools and Mastra workflows for researched Databricks demo assets",
  );
  p.addDeps(
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/appkit-mastra@workspace:*",
    "@dbx-tools/appkit-web-search@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/genie@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-generator@workspace:*",
    "@dbx-tools/shared-genie@workspace:*",
    "@databricks/appkit@catalog:",
    "@databricks/sdk-experimental@catalog:",
    "@mastra/core@catalog:",
    "ai@catalog:",
    "cheerio@catalog:",
    "zod@catalog:",
  );
});

// node-postgres: connection-correct Postgres utilities shared by packages.
// Advisory locks reserve one PoolClient for the full protected callback.
project.applyToProjects(root, { identifierName: "postgres", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Connection-correct PostgreSQL advisory locks and LISTEN/NOTIFY topic bus for Node.js",
  );
  p.addDeps("@dbx-tools/lakebase@workspace:*", "@dbx-tools/shared-core@workspace:*", "pg@catalog:");
  projectJs.addOptionalPeer(p, "@databricks/appkit@catalog:");
  p.addDevDeps("@types/pg@catalog:");
});

// node-search: extensions around AppKit's beta `aiSearch` plugin. Native AppKit
// owns Vector Search reads; this package adds agent tools, federated search,
// index lifecycle, and an AppKit-compatible Lakebase full-text provider.
// Reuses node-model to resolve an embedding endpoint for index creation and
// consumes the browser-safe shared-search extension contract.
project.applyToProjects(root, { identifierName: "search", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Agent tools, federated search, index lifecycle, and Lakebase full-text extensions for AppKit AI Search",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-search@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@databricks/appkit@catalog:",
    "@databricks/sdk-experimental@catalog:",
    "@mastra/core@catalog:",
    // pg powers `lakebaseAiSearch`, the PostgreSQL full-text implementation of
    // AppKit's AI Search provider contract.
    "pg@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps(
    "@types/express@catalog:",
    "@types/json-schema@catalog:",
    "@types/pg@catalog:",
    "vitest@catalog:",
  );
  p.testTask.reset(
    "bun test test --pass-with-no-tests --path-ignore-patterns=test/lakebase-plugin.test.ts",
  );
  p.testTask.exec("bunx vitest run test/lakebase-plugin.test.ts");
});

// node-appkit-mastra: the AppKit Mastra agent layer - agents, memory, MCP, observability,
// the Genie/model/chart/history tooling, and the AppKit `mastra` plugin +
// Express server. One package: nearly every module needs @mastra/core and the
// plugin composes memory/mcp/observability/server together, so the heavy deps
// (pg, fastembed, mcp, observability, express) can't be gated apart.
project.applyToProjects(root, { identifierName: "appkit-mastra", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "AppKit plugin and server-side toolkit for hosting Mastra agents in Databricks Apps",
  );
  p.addDeps(
    "@dbx-tools/cache@workspace:*",
    "@dbx-tools/shared-mastra@workspace:*",
    "@dbx-tools/shared-genie@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "@dbx-tools/shared-fs@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/fs@workspace:*",
    "@dbx-tools/genie@workspace:*",
    "@dbx-tools/appkit-model-gateway@workspace:*",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/model-protocol@workspace:*",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/path@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@databricks/appkit@catalog:",
    "@mastra/core@catalog:",
    "@mastra/ai-sdk@catalog:",
    "ai@catalog:",
    "@mastra/express@catalog:",
    // `plugin.ts` imports the `express` value (not just its types) to build
    // the plugin sub-app, so express is a real runtime dep - not only a peer
    // of `@mastra/express`. Declared so it resolves from this package's own
    // tree (e.g. under a source `link:`), not just when hoisted by a consumer.
    "express@catalog:",
    "@mastra/fastembed@catalog:",
    "@mastra/mcp@catalog:",
    // `@mastra/mcp` loads `@modelcontextprotocol/ext-apps`, whose SDK is a
    // peer. Some production installers omit that nested peer even though MCP
    // imports it at runtime, so publish the SDK from this package explicitly.
    "@modelcontextprotocol/sdk@catalog:",
    "@mastra/memory@catalog:",
    "@mastra/observability@catalog:",
    "@mastra/otel-bridge@catalog:",
    "@mastra/pg@catalog:",
    "@pydantic/monty@catalog:",
    // `mlflow.ts` statically imports runtime values (TraceLocationType,
    // TraceMetadataKey, TraceInfo, TraceState) from `@mlflow/core`, so the
    // module requires it at load time. Declared as a real dep - not an optional
    // peer - so it resolves from this package's own tree and is installed by
    // production/service installers that drop peers (same reason express and
    // `@modelcontextprotocol/sdk` are direct deps above).
    "@mlflow/core@catalog:",
    "@opentelemetry/api@catalog:",
    "@opentelemetry/core@catalog:",
    "@opentelemetry/sdk-trace-base@catalog:",
    "@opentelemetry/sdk-trace-node@catalog:",
    "zod@catalog:",
    "fuse.js@catalog:",
    "pg@catalog:",
    "yaml@catalog:",
  );
  p.addDevDeps(
    "@types/express@catalog:",
    "@types/json-schema@catalog:",
    "@types/pg@catalog:",
    "vitest@catalog:",
  );
  p.testTask.reset(
    "bun test test --pass-with-no-tests --path-ignore-patterns=test/toolkit.test.ts --path-ignore-patterns=test/genie-visualization-route.test.ts --path-ignore-patterns=test/embed-route.test.ts",
  );
  p.testTask.exec(
    "bunx vitest run test/toolkit.test.ts test/genie-visualization-route.test.ts test/embed-route.test.ts",
  );
  projectJs.addOptionalPeer(p, "@mastra/isolated-vm@catalog:");
  projectJs.addOptionalPeer(p, "@mastra/quickjs@catalog:");
  // `skills` (https://www.npmjs.com/package/skills) is the OPTIONAL Agent-Skills
  // CLI `remote-skills.ts` shells out to when present. Left as an optional peer
  // so consumers opt in; the runtime falls back to a direct fetch when it is
  // not installed. Present in devDeps for local typecheck/tests.
  projectJs.addOptionalPeer(p, "skills@^1");
});

root.pnpmWorkspace.allowBuild("isolated-vm");

// node-appkit-model-gateway: raw AppKit OpenAI/Anthropic protocol plugin.
// Direct Databricks and Unity Gateway paths stream without protocol re-encoding;
// ProviderV4 AI SDK packages own fallback translation. Foreground server
// construction belongs to cli-model-gateway.
project.applyToProjects(root, { identifierName: "appkit-model-gateway", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "AppKit model gateway for Databricks OpenAI, Anthropic, Codex, and AI Gateway APIs",
  );
  projectJs.applyIncludes(p, "scripts/**/*.ts");
  p.addDeps(
    "@databricks/appkit@catalog:",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/cache@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/model-protocol@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@ai-sdk/provider-utils@^5.0.0",
    "ai@catalog:",
    "js-tiktoken@^1.0.21",
    "zod@catalog:",
  );
  p.addDevDeps(
    "@types/express@catalog:",
    "openai@^6.16.0",
    "vitest@catalog:",
  );
  p.testTask.reset(
    "bun test test --pass-with-no-tests --path-ignore-patterns=test/plugin.test.ts --path-ignore-patterns=test/model-context.test.ts",
  );
  p.testTask.exec("bunx vitest run test/plugin.test.ts test/model-context.test.ts");
  p.tasks.tryFind("post-compile")?.exec("bun scripts/copy-manifest.ts");
  projectJs.addPackageFiles(p, "dist/plugins");
});

// node-path: filesystem path helpers - glob find, ignore rules, path
// matching, package scan, and watch. It shells out (node-core exec) and uses
// chokidar/glob, so it lives under packages/js/node/ (the `node` tag
// auto-applies). Pin explicit ranges: bare names resolve against the local
// registry, which can return stale majors (e.g. minimatch@3 lacks the
// `{ Minimatch }` ESM export the code imports, chokidar@1 predates the v4 API).
project.applyToProjects(root, { identifierName: "path", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Node filesystem path toolkit for discovery, matching, ignoring, scanning, and watching",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "glob@^13.0.6",
    "chokidar@^4.0.3",
    "ignore@^7.0.12",
    "minimatch@^10.2.5",
  );
});

// node-fs: local-disk FileSystem implementation of the shared-fs contract.
// shared-fs stays browser-safe (types only); the Node runtime lives here.
project.applyToProjects(root, { identifierName: "fs", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Node local-disk implementation of the dbx-tools browser-safe filesystem contract",
  );
  p.addDeps(
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-fs@workspace:*",
  );
});

// node-auth-gate: Better Auth runtime with email OTP, passkeys, caller-provided
// authorization/delivery, and Lakebase or SQLite persistence.
project.applyToProjects(root, { identifierName: "auth-gate", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "Passwordless authentication runtime built on Better Auth, email OTP, and passkeys",
  );
  p.addDeps(
    "@better-auth/passkey@catalog:",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "better-auth@catalog:",
    "env-paths@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps("vitest@catalog:");
});

// node-tunnel (`@dbx-tools/tunnel`): fronts a Databricks App with Portr and/or FRP
// tunnel + @dbx-tools/auth-gate passwordless gate, consumed IN-PROCESS through
// `@dbx-tools/appkit`'s `createApp` interceptor context.
// `tunnelInterceptor` sets DATABRICKS_HOST, installs/runs selected clients pointed
// at the app's public port, and stops them through AppKit's shutdown lifecycle.
// The authGate AppKit plugin composes Better Auth with the
// email transport and native Lakebase or SQLite storage, then registers one
// handler + gating middleware on the app's OWN Express server.
project.applyToProjects(root, { identifierName: "tunnel", tags: "node" }, (p) => {
  p.package.addField(
    "description",
    "In-process public Portr and FRP tunnels protected by the dbx-tools authentication gate",
  );
  p.addDeps(
    "@dbx-tools/auth-gate@workspace:*",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@databricks/appkit@catalog:",
    "@types/express@catalog:",
    "better-call@catalog:",
    "http-proxy-3@catalog:",
    "zod@catalog:",
  );
  p.addDevDeps(`@types/bun@${bunWorkflow.BUN_VERSION}`);
  if (p instanceof projectJs.DBXToolsTypeScriptProject && p.tsconfig) {
    new javascript.TypescriptConfig(p, {
      fileName: "assets/tsconfig.json",
      extends: javascript.TypescriptConfigExtends.fromTypescriptConfigs([p.tsconfig]),
      compilerOptions: {
        lib: ["ESNext", "DOM", "DOM.Iterable"],
        noEmit: true,
        target: "ESNext",
        types: ["node", "bun"],
      },
      include: ["*.ts"],
    });
  }
  p.tasks.tryFind("pre-compile")?.exec("bunx tsc --build assets/tsconfig.json");
  p.tasks.tryFind("pre-compile")?.exec("bun assets/build-login-client.ts");
  // `@dbx-tools/email` is OPTIONAL: only the OTP gate's code delivery needs it, and
  // it is imported LAZILY (`send-code.ts`). A tunnel used without the gate (or in
  // `--insecure` mode) needs no mail transport, so it is an optional peer rather
  // than a hard dep; the app that mounts `authGate` provides it. Kept as a devDep
  // so it resolves for this package's own tests.
  projectJs.addOptionalPeer(p, "@dbx-tools/email@workspace:*");
});

// Shared contracts

// shared-appkit: browser-safe contracts for dbx-tools AppKit extensions.
project.applyToProjects(root, { identifierName: "shared-appkit", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe contracts for dbx-tools AppKit plugins and development diagnostics",
  );
  p.addDeps("zod@catalog:");
});

// shared-auth: browser-safe passwordless and Databricks authentication schemas.
project.applyToProjects(root, { identifierName: "shared-auth", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe passwordless and Databricks authentication schemas and types",
  );
  p.addDeps(
    "@better-auth/passkey@catalog:",
    "@dbx-tools/shared-core@workspace:*",
    "@simplewebauthn/browser@catalog:",
    "better-auth@catalog:",
    "zod@catalog:",
  );
});

project.applyToProjects(root, { identifierName: "shared-lakebox", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe contracts for the app Lakebox, user services, commands, metrics, and routes",
  );
  p.addDeps("zod@catalog:");
});

// shared-model: browser-safe zod wire contracts + pure endpoint classifier.
project.applyToProjects(root, { identifierName: "shared-model", tags: "shared" }, (p) => {
  p.package.addField("description", "Browser-safe model selection contract and classifier");
  p.addDeps(
    "@dbx-tools/dbx-model-catalog@catalog:",
    "@dbx-tools/shared-core@workspace:*",
    "zod@catalog:",
  );
});

project.applyToProjects(root, { identifierName: "shared-model-gateway", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe model-gateway schemas and model discovery client",
  );
  p.addDeps(
    "@dbx-tools/dbx-model-catalog@catalog:",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "zod@catalog:",
  );
});

project.applyToProjects(root, { identifierName: "shared-graphiti", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe Graphiti options, defaults, and runtime configuration",
  );
  p.addDeps(
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "zod@catalog:",
  );
});

project.applyToProjects(root, { identifierName: "shared-fs", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe filesystem contract and abstract base for rooted storage backends",
  );
  p.addDeps("@dbx-tools/shared-core@workspace:*");
});

// shared-email: browser-safe zod wire contract for the email add-on (message
// + result + sender options). Pure zod, shared by the server sender, Mastra
// tool, and React approval UI.
project.applyToProjects(root, { identifierName: "shared-email", tags: "shared" }, (p) => {
  p.package.addField("description", "Browser-safe email sending schemas and inferred types");
  p.addDeps("zod@catalog:");
});

// shared-email-template: universal React Email presentation shared by the
// Node transport and browser previews. It stays free of Node/DOM APIs; JSX is
// only syntax for composing React Email's runtime-agnostic components.
project.applyToProjects(root, { identifierName: "shared-email-template", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Universal React Email presentation shared by dbx-tools server and browser surfaces",
  );
  p.addDeps(
    "@dbx-tools/shared-core@workspace:*",
    "@react-email/components@catalog:",
    "react@catalog:",
  );
  p.addDevDeps("@types/react@catalog:");
});

// shared-search: browser-safe zod wire contract for the AI Search add-on -
// the search request / hit / result shapes, the universal-search request, the
// document + upsert shapes, and the index-catalogue client config. Pure zod,
// shared by the server client, the Mastra tools, the routes, and the React
// search box.
project.applyToProjects(root, { identifierName: "shared-search", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe schemas and extension types for AppKit-compatible AI Search providers",
  );
  p.addDeps("zod@catalog:");
});

// shared-mastra: browser-safe wire contract + embed-marker grammar + route
// segments for the Mastra add-on's clientConfig surface. Pure zod; extends
// the genie + model wire schemas.
project.applyToProjects(root, { identifierName: "shared-mastra", tags: "shared" }, (p) => {
  p.package.addField("description", "Browser-safe contracts for the AppKit Mastra plugin");
  p.addDeps(
    "@dbx-tools/dbx-model-catalog@catalog:",
    "zod@catalog:",
    "@dbx-tools/shared-genie@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
  );
});

// shared-genie: browser-safe Genie wire contracts + the high-level chat event
// vocabulary and detectors. `src/dashboards.ts` is GENERATED here by the engine's
// synth-time codegen from the Databricks SDK `.d.ts` (the typed codegen input
// below names the source); `src/genie-model.ts` extends those schemas with the
// fields Genie ships on the wire that the SDK does not type yet.
//
// The generated schemas live HERE rather than in a package of their own: shared-genie
// is their only consumer, both are zod-only browser-safe contracts, and the generator
// writes a generated module alongside hand-written ones without complaint. A separate
// package would buy a boundary and cost an extra hop for every Genie type. The SDK
// stays a devDep - codegen reads its declarations, nothing imports it at runtime.
project.applyToProjects(root, { identifierName: "shared-genie", tags: "shared" }, (p) => {
  p.package.addField(
    "description",
    "Browser-safe Genie schemas, event vocabulary, and snapshot diff helpers",
  );
  p.addDeps("@dbx-tools/shared-core@workspace:*", "zod@catalog:");
  p.addDevDeps("@databricks/sdk-experimental@catalog:");
  p.dbxToolsConfig.codegenInputs.push(
    "node_modules/@databricks/sdk-experimental/dist/apis/dashboards/model.d.ts",
  );
});

// The projen engine (`@dbx-tools/projen`) lives in `projen/`, now a member of
// the single bun workspace (added via `extraWorkspaceMembers`). It synthesizes
// itself, so there is no engine rule here.

// CLI packages

// cli-args: Zod-to-Commander binding for any CLI. Kept as its own package so
// consuming projects can generate flags without installing the full dbx CLI.
project.applyToProjects(root, { identifierName: "cli-args", tags: "cli" }, (p) => {
  p.package.addField(
    "description",
    "Commander argument generation from Zod object schemas for dbx-tools CLIs",
  );
  p.addDeps("@dbx-tools/core@workspace:*", "@dbx-tools/shared-core@workspace:*");
});

// cli-service: a product-agnostic systray host plus Commander lifecycle command.
// It remains public because consuming published CLIs load its compiled runtime;
// marking it private would leave those manifests with an unresolvable dependency.
project.applyToProjects(root, { identifierName: "cli-service", tags: "cli" }, (p) => {
  p.package.addField(
    "description",
    "Cross-platform service lifecycle, uv Python runtimes, and system tray menus for CLIs",
  );
  p.addDeps(
    "@dbx-tools/cli-args@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    `bun@${bunWorkflow.BUN_VERSION}`,
    "systray2@catalog:",
  );
});

// Consolidated CLI. Feature command modules remain behind dynamic imports, so
// the single package does not eagerly load AppKit, Graphiti, tunnel, proxy, or
// model-gateway dependencies when another command is selected.
project.applyToProjects(root, { identifierName: "cli", tags: "cli" }, (p) => {
  p.package.addField(
    "description",
    "The dbx CLI for workspace lifecycle, AppKit environment, Databricks OAuth, and gated tunnels",
  );
  p.package.addBin({
    [SCOPE]: "./bin/dbx-tools.ts",
    dbx: "./bin/dbx-tools.ts",
    "dbx-genie": "./bin/dbx-genie.ts",
    "dbx-graphiti": "./bin/dbx-graphiti.ts",
    "dbx-lakebase-proxy": "./bin/dbx-lakebase-proxy.ts",
    "dbx-model-gateway": "./bin/dbx-model-gateway.ts",
  });
  p.addDeps(
    "@clack/prompts@catalog:",
    "@databricks/appkit@catalog:",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/appkit-generator@workspace:*",
    "@dbx-tools/appkit-model-gateway@workspace:*",
    "@dbx-tools/appkit-web-search@workspace:*",
    "@dbx-tools/auth@workspace:*",
    "@dbx-tools/auth-gate@workspace:*",
    "@dbx-tools/cli-args@workspace:*",
    "@dbx-tools/cli-service@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/email@workspace:*",
    "@dbx-tools/appkit-memory@workspace:*",
    "@dbx-tools/lakebase@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-email@workspace:*",
    "@dbx-tools/shared-generator@workspace:*",
    "@dbx-tools/shared-graphiti@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "@dbx-tools/tunnel@workspace:*",
    "concurrently@catalog:",
    "clean-stack@^3.0.1",
    "get-port@^7.1.0",
    "http-proxy-3@catalog:",
    "pg@catalog:",
    "semver@catalog:",
    "smol-toml@catalog:",
    "yaml@catalog:",
  );
  p.addDevDeps("@types/pg@catalog:", "@types/semver@catalog:", "vitest@catalog:");
  p.testTask.reset(
    "bun test test --pass-with-no-tests --path-ignore-patterns=test/model-gateway-server.test.ts",
  );
  p.testTask.exec("bunx vitest run test/model-gateway-server.test.ts");
});

// UI packages

// Common AppKit UI package. Foundation, branding, auth, email, and search stay
// tree-shakeable behind distinct subpath exports; Mastra remains separate
// because it carries a larger optional dependency family.
project.applyToProjects(root, { identifierName: "ui", tags: "ui" }, (p) => {
  p.package.addField(
    "description",
    "AppKit React foundation with branding, authentication, data tables, email, and search surfaces",
  );
  p.addDeps(
    "@better-auth/passkey@catalog:",
    "@databricks/appkit-ui@catalog:",
    "@dbx-tools/shared-appkit@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-email@workspace:*",
    "@dbx-tools/shared-email-template@workspace:*",
    "@dbx-tools/shared-search@workspace:*",
    "@tanstack/react-table@catalog:",
    "lucide-react@catalog:",
    "shiki@catalog:",
    "tailwindcss@catalog:",
    "streamdown@catalog:",
  );
  projectJs.addExports(p, {
    "./branding/assets/icon-light.svg": "./src/branding/generated/icon-light.svg",
    "./branding/assets/icon-dark.svg": "./src/branding/generated/icon-dark.svg",
    "./branding/assets/logo-light.svg": "./src/branding/generated/logo-light.svg",
    "./branding/assets/logo-dark.svg": "./src/branding/generated/logo-dark.svg",
  });
  p.tasks.tryFind("pre-compile")?.exec("bun ../../../../branding/generate-package-assets.mjs");
});

// ui-mastra: the full Mastra chat UI - the self-contained `MastraChat`
// drop-in and its `useMastraChat` driver, the controlled `ChatView` shell, the
// `MastraPluginClient` + hooks (model catalogue, native memory paging, suggestions,
// inline chart/statement embeds), markdown + data-grid + chart rendering, and
// conversation-thread management. Consumes the browser-safe wire contracts
// (shared-mastra/genie/model) and renders through ui-appkit's UI kit. `ui`-tagged.
project.applyToProjects(root, { identifierName: "ui-mastra", tags: "ui" }, (p) => {
  p.package.addField("description", "React chat UI for the AppKit-Mastra plugin");
  p.addDeps(
    "@databricks/appkit-ui@catalog:",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-mastra@workspace:*",
    "@dbx-tools/shared-genie@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/shared-model-gateway@workspace:*",
    "@dbx-tools/ui@workspace:*",
    "@mastra/client-js@catalog:",
    // Native persisted-message conversion used by browser history hydration.
    "@mastra/core@catalog:",
    "@tanstack/react-table@catalog:",
    "ai@catalog:",
    "echarts@catalog:",
    "echarts-for-react@catalog:",
    "lucide-react@catalog:",
    "marked@catalog:",
    "sql-formatter@catalog:",
    "streamdown@catalog:",
    "zod@catalog:",
  );
  projectJs.addOptionalPeer(p, "react-router-dom@catalog:");
  // exports: `./react` + `./styles.css` + `./package.json` come from the `ui`
  // tag's component-library default.
});

project.applyToProjects(root, { identifierName: "ui-lakebox", tags: "ui" }, (p) => {
  p.package.addField("description", "React controls for the app Lakebox, user services, and metrics");
  p.addDeps(
    "@databricks/appkit-ui@catalog:",
    "@dbx-tools/shared-lakebox@workspace:*",
    "@dbx-tools/ui@workspace:*",
    "eventsource-parser@catalog:",
    "lucide-react@catalog:",
  );
});

// ---------------------------------------------------------------------------
// Demo app
// ---------------------------------------------------------------------------
// One Bun/AppKit application rooted at packages/demo with client/ and server/.
project.applyToProjects(root, { path: "packages/demo" }, (p) => {
  p.addDeps(
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/appkit-generator@workspace:*",
    "@dbx-tools/appkit-lakebox@workspace:*",
    "@dbx-tools/appkit-mastra@workspace:*",
    "@dbx-tools/appkit-memory@workspace:*",
    "@dbx-tools/appkit-web-search@workspace:*",
    "@dbx-tools/core@workspace:*",
    "@dbx-tools/databricks@workspace:*",
    "@dbx-tools/email@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/search@workspace:*",
    "@dbx-tools/shared-auth@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-email-template@workspace:*",
    "@dbx-tools/shared-generator@workspace:*",
    "@dbx-tools/shared-mastra@workspace:*",
    "@dbx-tools/shared-search@workspace:*",
    "@dbx-tools/ui@workspace:*",
    "@dbx-tools/ui-lakebox@workspace:*",
    "@dbx-tools/ui-mastra@workspace:*",
    "@dbx-tools/tunnel@workspace:*",
    "@mastra/core@catalog:",
    "lucide-react@catalog:",
    "react-router-dom@catalog:",
    "sharp@catalog:",
    "zod@catalog:",
  );
});

// ---------------------------------------------------------------------------
// Python uv workspace
// ---------------------------------------------------------------------------
const PYTHONMONKEY_REQUIREMENT = "pythonmonkey==1.3.2";

const pythonPackages: projectPy.PythonPackageOptions[] = [
  {
    directory: "node-runtime",
    description: "Shared PythonMonkey runtime and lazy Node.js bootstrap",
    dependencies: ["databricks-sdk>=0.40,<1"],
    nodeRuntime: true,
    scripts: {
      "dbx-tools-node-runtime": "dbx_tools.node_runtime.__main__:main",
    },
  },
  {
    directory: "graphiti",
    description: "Unified Graphiti REST, MCP, model routing, and PostgreSQL graph runtime",
    dependencies: [
      "asyncpg>=0.30,<1",
      "fastapi>=0.115,<1",
      `graphiti-core==${GRAPHITI_UPSTREAM_RELEASE.version}`,
      "httpx>=0.28,<1",
      `mcp${GRAPHITI_UPSTREAM_RELEASE.mcpRequirement}`,
      "openai>=2.41,<3",
      "platformdirs>=4,<5",
      "post-graph>=1.8,<2",
      "pydantic-settings>=2,<3",
      "pyyaml>=6,<7",
      "typing-extensions>=4,<5",
      "uvicorn>=0.44",
    ],
    optionalDependencies: {
      dev: ["embedded-postgres>=18.6.3,<19", PYTHONMONKEY_REQUIREMENT],
    },
    sync: [
      {
        name: "graphiti_server",
        source: `graph-service @ git+https://github.com/getzep/graphiti.git@${GRAPHITI_UPSTREAM_RELEASE.syncCommit}#subdirectory=server`,
        include: ["graph_service/**/*.py"],
      },
      {
        name: "graphiti_mcp",
        source: `mcp-server @ git+https://github.com/getzep/graphiti.git@${GRAPHITI_UPSTREAM_RELEASE.syncCommit}#subdirectory=mcp_server/src`,
        include: [
          "graphiti_mcp_server.py",
          "config/**/*.py",
          "models/**/*.py",
          "services/**/*.py",
          "utils/**/*.py",
        ],
        replace: {
          [pythonBlock(
            8,
            /*python*/ `
              self._queue_workers: dict[str, bool] = {}
              # Store the graphiti client after initialization
            `,
          )]: pythonBlock(
            8,
            /*python*/ `
              self._queue_workers: dict[str, bool] = {}
              self._worker_tasks: dict[str, asyncio.Task[None]] = {}
              self._queue_errors: dict[str, list[Exception]] = {}
              # Store the graphiti client after initialization
            `,
          ),
          "            asyncio.create_task(self._process_episode_queue(group_id))":
            "            self._worker_tasks[group_id] = asyncio.create_task(self._process_episode_queue(group_id))",
          [pythonBlock(
            20,
            /*python*/ `
              logger.error(
                  f'Error processing queued episode for group_id {group_id}: {str(e)}'
              )
            `,
          )]: pythonBlock(
            20,
            /*python*/ `
              logger.exception(
                  'Error processing queued episode for group_id %s', group_id
              )
              self._queue_errors.setdefault(group_id, []).append(e)
            `,
          ),
          "            logger.error(f'Unexpected error in queue worker for group_id {group_id}: {str(e)}')":
            pythonBlock(
              12,
              /*python*/ `
                logger.exception(
                    'Unexpected error in queue worker for group_id %s', group_id
                )
              `,
            ),
          [pythonBlock(
            12,
            /*python*/ `
              except Exception as e:
                  logger.error(f'Failed to process episode {uuid} for group {group_id}: {str(e)}')
            `,
          )]: pythonBlock(
            12,
            /*python*/ `
              except Exception:
                  logger.exception(
                      'Failed to process episode %s for group %s', uuid, group_id
                  )
            `,
          ),
          [pythonBlock(
            4,
            /*python*/ `
              except Exception as e:
                  logger.error(f'Error initializing Graphiti MCP server: {str(e)}')
            `,
          )]: pythonBlock(
            4,
            /*python*/ `
              except Exception:
                  logger.exception('Error initializing Graphiti MCP server')
            `,
          ),
          [pythonBlock(
            12,
            /*python*/ `
              self._queue_workers[group_id] = False
              logger.info(f'Stopped episode queue worker for group_id: {group_id}')
            `,
          )]: pythonBlock(
            12,
            /*python*/ `
              self._queue_workers[group_id] = False
              self._worker_tasks.pop(group_id, None)
              logger.info(f'Stopped episode queue worker for group_id: {group_id}')
            `,
          ),
          [`${pythonBlock(
            4,
            /*python*/ `
              def get_queue_size(self, group_id: str) -> int:
            `,
          )}\n`]: `${pythonBlock(
            4,
            /*python*/ `
              async def wait_until_idle(self, group_id: str | None = None) -> None:
                  """Wait until queued and in-flight episode work completes."""
                  group_ids = (
                      [group_id]
                      if group_id is not None and group_id in self._episode_queues
                      else list(self._episode_queues)
                      if group_id is None
                      else []
                  )
                  await asyncio.gather(*(self._episode_queues[key].join() for key in group_ids))
                  errors = [
                      error
                      for key in group_ids
                      for error in self._queue_errors.pop(key, [])
                  ]
                  if errors:
                      raise RuntimeError(f'Queued episode processing failed: {errors[0]}') from errors[0]

              async def close(self) -> None:
                  """Drain episode work and stop idle queue workers."""
                  error: Exception | None = None
                  try:
                      await self.wait_until_idle()
                  except Exception as caught:
                      error = caught
                  tasks = list(self._worker_tasks.values())
                  for task in tasks:
                      task.cancel()
                  if tasks:
                      await asyncio.gather(*tasks, return_exceptions=True)
                  self._worker_tasks.clear()
                  self._queue_workers.clear()
                  self._queue_errors.clear()
                  if error is not None:
                      raise error

              def get_queue_size(self, group_id: str) -> int:
            `,
          )}\n`,
          "uuid (str, optional): Optional UUID for the episode":
            "uuid (str, optional): UUID of an existing episode to update; omit it to create a new episode",
        },
      },
    ],
    nodeBindings: [
      {
        package: "@dbx-tools/shared-core",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/shared-model",
      },
      {
        package: "@dbx-tools/shared-graphiti",
      },
      {
        package: "@dbx-tools/auth",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/model",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/lakebase",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/postgres",
        modules: ["bindings"],
      },
    ],
  },
];

new projectPy.DBXToolsPythonWorkspace(root, {
  root: PYTHON_ROOT,
  packages: pythonPackages,
  dependencies: ["dbx-tools-graphiti"],
  devDependencies: [
    PYTHONMONKEY_REQUIREMENT,
    "tomli>=2,<3; python_version < '3.11'",
  ],
  requiresPython: ">=3.10,<4",
  ruffTarget: "py310",
  workflowPythonVersion: "3.10",
  // This workspace uses two trusted corporate indexes. The first can lag the
  // local devpi index, so uv must consider the pinned version from both.
  indexStrategy: "unsafe-best-match",
  lintPaths: ["packages/py"],
  ruffExcludes: ["packages/py/graphiti/src/dbx_tools/graphiti/postgraph"],
  release: true,
});
root.testTask.spawn(root.tasks.tryFind("py:lint")!);
root.addTask("graphiti:smoke:embedded", {
  exec: "cd packages/py/graphiti && uv run --extra dev python smoke/postgraph_restart.py",
  description: "Smoke-test the embedded PostGraph driver and restart persistence",
});
root.addTask("graphiti:smoke:mastra", {
  exec: "bun packages/js/node/appkit-memory/smoke/mastra-tool.ts",
  description: "Smoke-test the memory plugin through its lazy Graphiti fallback",
  receiveArgs: true,
});
root.addTask("graphiti:sync:verify-tag", {
  exec: `bun -e 'const expected = "${GRAPHITI_UPSTREAM_RELEASE.tagCommit}"; const result = Bun.spawnSync(["git", "ls-remote", "https://github.com/getzep/graphiti.git", "refs/tags/${GRAPHITI_UPSTREAM_RELEASE.tag}"]); if (result.exitCode !== 0) throw new Error(result.stderr.toString()); const actual = result.stdout.toString().trim().split(/\\s+/)[0]; if (actual !== expected) throw new Error(\`Graphiti tag resolved to \${actual}, expected \${expected}\`);'`,
  description: "Verify the Graphiti sync commit matches its release tag",
});
new BrandPackageAssets(root);
new YamlFile(root, ".slopconfig.yaml", {
  editGitignore: false,
  obj: {
    version: "2.0",
    ignore: () => slopDetectorIgnorePatterns(root.outdir),
    phantom_import_allowlist: ["dbx_tools", "pytest", "pythonmonkey", "starlette", "tomli"],
    patterns: {
      disabled: ["function_clone_cluster"],
      god_function: {
        domain_overrides: [
          {
            function_pattern: "add_memory_sync",
            complexity_threshold: 10,
            lines_threshold: 80,
            reason: "Public tool signature, field documentation, and typed forwarding",
          },
        ],
      },
    },
  },
});

// ---------------------------------------------------------------------------
// Root development commands
// ---------------------------------------------------------------------------
// These commands orchestrate repository-wide development flows. Capability
// generation and package servers remain tasks on the package that owns them.

// In-repo runners for the CLI, mirroring the two bins the published
// `@dbx-tools/cli` installs (`dbx-tools` + the short `dbx` alias). bun runs the
// `.ts` entry directly.
for (const task of [SCOPE, "dbx"]) {
  const command = "bun packages/js/cli/dbx-tools/bin/dbx-tools.ts";
  root.addTask(task, {
    exec: command,
    receiveArgs: true,
  });
  root.setScript(task, command);
}

// Run the AppKit backend with its documented Vite middleware HMR. Omit
// `staticPath` in development so `server()` serves `packages/demo/client`
// on the same port. `--watch-disable` / `-d` keeps that HMR without restarting
// sidecars or the authenticated tunnel.
// `--watch-include` replaces the default workspace-package watch set.
// `.env` is the committed-shape local secret file; `.env.local` optionally
// overlays it. Both `--env-file` flags are missing-file tolerant under bun, so
// a laptop with only `.env` still supplies the email plugin's SMTP settings.
root.addTask("demo", {
  env: {
    NODE_ENV: "development",
    BUN_CONFIG_ELIDE_LINES: "0",
  },
  exec: "bun scripts/run-demo.ts",
  receiveArgs: true,
  description: "Run the local AppKit demo with Vite HMR on the AppKit server port",
});
root.addTask("demo:deploy", {
  exec: "bun scripts/demo-deploy.ts",
  receiveArgs: true,
  description: "Stage local artifacts and deploy the AppKit demo to its configured workspace",
});
root.addTask("slop:review", {
  exec: "slop-detector review . --format json --config .slopconfig.yaml",
  receiveArgs: true,
  description: "Review repository code while honoring generated gitignore exclusions",
});
root.setScript(
  "slop:review",
  "slop-detector review . --format json --config .slopconfig.yaml",
);

// The generated release workflow publishes every npm workspace member,
// including `@dbx-tools/projen`.

root.synth();
