/** Root Projen entry point; repository-specific configuration lives under `projenrc/`. */
import { projectJs } from "@dbx-tools/projen";
import { ALLOW_BUILDS, CATALOG, PNPM_OVERRIDES } from "./projenrc/catalog.ts";
import { SCOPE } from "./projenrc/constants.ts";
import { configureLint } from "./projenrc/lint.ts";
import { applyPackageSpecs, type PackageSpec } from "./projenrc/package-spec.ts";
import { CLI_UI_PACKAGE_SPECS } from "./projenrc/packages/cli-ui.ts";
import { NODE_PACKAGE_SPECS } from "./projenrc/packages/node.ts";
import { SHARED_PACKAGE_SPECS } from "./projenrc/packages/shared.ts";
import { configurePython } from "./projenrc/python.ts";
import { RELEASE_DOCS, RELEASE_VALIDATION_TASKS } from "./projenrc/release.ts";
import { configureRepository } from "./projenrc/repository.ts";
import { configureReleasePreflight, configureTasks } from "./projenrc/tasks.ts";

const PACKAGE_SPECS: readonly PackageSpec[] = [
  ...SHARED_PACKAGE_SPECS,
  ...NODE_PACKAGE_SPECS,
  ...CLI_UI_PACKAGE_SPECS,
];

const root = new projectJs.DBXToolsNodeProject({
  name: `@${SCOPE}/root`,
  scope: SCOPE,
  packageRoots: ["packages/js"],
  appRoot: "packages/demo",
  appBundle: false,
  resolvePackageOptions: (pkg, defaults) => {
    let resolved = defaults;
    if (pkg.memberPath === "packages/js/cli/dbx-tools") {
      resolved = { ...defaults, name: `@${SCOPE}/cli` };
    } else if (pkg.memberPath === "packages/js/ui/appkit") {
      resolved = { ...defaults, name: `@${SCOPE}/ui` };
    }
    const identifier = projectJs.PackageIdentifier.parse(resolved.name)?.name;
    const spec = PACKAGE_SPECS.find(
      (candidate) => candidate.path === pkg.memberPath || candidate.identifier === identifier,
    );
    return { ...resolved, ...(spec?.vitestFiles ? { vitestFiles: spec.vitestFiles } : {}) };
  },
  catalog: CATALOG,
  allowBuilds: ALLOW_BUILDS,
  pnpmOptions: {
    workspaceYamlOptions: {
      overrides: PNPM_OVERRIDES,
    },
  },
  github: true,
  githubOptions: { mergify: false, pullRequestLint: false },
  autoMerge: false,
  buildWorkflow: false,
  releaseDocs: RELEASE_DOCS,
  releaseValidationTasks: [...RELEASE_VALIDATION_TASKS],
  serialTestFiles: [
    "packages/js/cli/args/test/args.test.ts",
    "packages/js/node/email/test/transport.test.ts",
    "packages/js/node/appkit-memory/test/mastra.test.ts",
    "packages/js/node/appkit-mastra/test/remote-skills.smoke.test.ts",
    "packages/js/node/model-runtime/test/gateway.test.ts",
    "packages/js/node/model-runtime/test/registry.test.ts",
    "packages/js/node/core/test/exec.smoke.test.ts",
    "packages/js/node/core/test/file-lock.smoke.test.ts",
    "packages/js/node/lakebox/test/_ssh.smoke.test.ts",
    "projen/test/external-project.smoke.test.ts",
    "projen/test/package-metadata.test.ts",
    "projen/test/python-node-bindings-generator.smoke.test.ts",
    "projen/test/task-cli.test.ts",
    "test/test-tier-policy.test.ts",
  ],
  // The generator synthesizes itself, so it joins as an external workspace member.
  extraWorkspaceMembers: ["projen"],
  // Changes to generator ownership and shared branding need a full synthesis.
  // Ordinary package source edits are handled by the focused sync watcher.
  syncResynthPaths: ["branding/brand.yaml", "branding/assets", "projen/src"],
  devDeps: [
    // The catalog's optional WebSocket peers are build inputs when its Node
    // client is bundled into the generated PythonMonkey model runtime.
    "@chanx-js/client@catalog:",
    "@dbx-tools/appkit@workspace:*",
    "@dbx-tools/appkit-mastra@workspace:*",
    "@dbx-tools/auth@workspace:*",
    // The CLI owns the command package table its optional peers derive from.
    "@dbx-tools/cli@workspace:*",
    "@dbx-tools/cli-args@workspace:*",
    "@dbx-tools/cli-service@workspace:*",
    "@dbx-tools/core@workspace:*",
    // The demo deploy script reads the demo's agent identifiers.
    "@dbx-tools/demo@workspace:*",
    "@dbx-tools/dev@workspace:*",
    "@dbx-tools/lakebase@workspace:*",
    "@dbx-tools/model@workspace:*",
    "@dbx-tools/path@workspace:*",
    "@dbx-tools/postgres@workspace:*",
    "@dbx-tools/shared-core@workspace:*",
    "@dbx-tools/shared-graphiti@workspace:*",
    "@dbx-tools/shared-mastra@workspace:*",
    "@dbx-tools/shared-model@workspace:*",
    "@dbx-tools/projen@workspace:*",
    // Chat probes consume the native AI SDK event parser.
    "ai@catalog:",
    "commander@catalog:",
    "marked@catalog:",
    "node-stdlib-browser@^1.3.1",
    // The demo deploy script grants Lakebase schemas through node-postgres.
    "pg@catalog:",
    "@types/pg@catalog:",
    "pynect@catalog:",
    "sharp@catalog:",
    "whatwg-url@14.2.0",
    "yaml@catalog:",
    // The shared brand namespace is Zod-backed and loads during synthesis.
    "zod@catalog:",
  ],
});

const bunfig = root.tryFindObjectFile("bunfig.toml")!;
bunfig.addOverride("install.linker", "isolated");
bunfig.addOverride("install.globalStore", true);

// Trial: Bun omits registry URLs from bun.lock when the registry serves tarballs
// under its own URL, so automatic cleanup is off here. The `bun-lockfile` task
// stays available for `--check`. Delete this block to restore the cleanup.
const lockfileCleanupStep = root.package.installTask.steps.findIndex(
  ({ spawn }) => spawn === "bun-lockfile",
);
if (lockfileCleanupStep < 0) throw new Error("Root install task has no bun-lockfile step");
root.package.installTask.removeStep(lockfileCleanupStep);
root.package.removeScript("postinstall");

root.rootTsconfig?.config?.addInclude("projenrc/**/*.ts");
applyPackageSpecs(root, PACKAGE_SPECS);
configureLint(root);
configureTasks(root);
configureRepository(root);
configurePython(root);
configureReleasePreflight(root);

root.synth();
