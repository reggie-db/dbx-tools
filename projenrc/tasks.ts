/** Repository documentation, diagnostics, and development task configuration. */

import type { projectJs } from "@dbx-tools/projen";

import { SCOPE } from "./constants.ts";

/** Configure documentation, diagnostics, CLI, demo, and review tasks. */
export function configureTasks(root: projectJs.DBXToolsNodeProject): void {
  root.addTask("docs:check-readme-policy", {
    description: "Check package README policies without generating or building documentation",
    exec: "bun test --no-orphans --isolate --timeout=0 docs/scripts/repository-docs.test.mjs",
  });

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

  for (const task of [SCOPE, "dbx"]) {
    const command = "bun packages/js/cli/dbx-tools/bin/dbx-tools.ts";
    root.setScript(task, command);
  }

  root.addTask("demo", {
    env: { NODE_ENV: "development", BUN_CONFIG_ELIDE_LINES: "0" },
    exec: "bun scripts/run-demo.ts",
    receiveArgs: true,
    description: "Run the local AppKit demo with Vite HMR on the AppKit server port",
  });
  root.addTask("demo:deploy", {
    exec: "bun scripts/demo-deploy.ts",
    receiveArgs: true,
    description: "Stage local artifacts and deploy the AppKit demo to its configured workspace",
  });
  const slopCommand =
    "slop-detector scan . --project --format json --config .slopconfig.yaml --ci-mode hard --ci-report";
  root.setScript("slop:review", slopCommand);
}

/** Configure release checks after repository and Python tasks exist. */
export function configureReleasePreflight(root: projectJs.DBXToolsNodeProject): void {
  const releasePreflight = root.addTask("release:preflight", {
    description: "Run source quality checks before release preparation changes generated versions",
  });
  for (const taskName of [
    "eslint",
    "format:check",
    "python-node-runtime:check",
    "python-node-bindings:check",
    "graphiti:python-sync:check",
    "py:sync",
    "py:lint",
    "docs:check-source",
    "docs:check-readmes",
    "docs:check-readme-policy",
  ]) {
    releasePreflight.spawn(root.tasks.tryFind(taskName)!);
  }
  root.tasks.tryFind("release")!.prependSpawn(releasePreflight);
}
