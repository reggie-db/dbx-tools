/** Local and remote release configuration owned by the root project. */

import { release } from "@dbx-tools/projen";
import { github } from "projen";

import { DOCS_BUILD_ROOT } from "./constants.ts";

/** Documentation build and deployment steps for tag releases. */
export const RELEASE_DOCS = {
  siteUrl: "https://docs.dbx.tools",
  base: "/",
  manualDeploy: true,
  prepareSteps: [
    {
      name: "Setup Node.js",
      uses: github.ActionRefs.ACTIONS_SETUP_NODE,
      with: { "node-version": release.NODE_VERSION },
    },
    { name: "Configure Pages", uses: "actions/configure-pages@v5" },
    { name: "Generate docs from READMEs", run: "bun docs/scripts/sync-readmes.mjs" },
    { name: "Install docs dependencies", run: `bun install --cwd ${DOCS_BUILD_ROOT}/site` },
  ],
  buildSteps: [
    { name: "Generate API docs", run: "bun docs/scripts/generate-api-docs.mjs" },
    { name: "Check generated Markdown links", run: "bun docs/scripts/check-generated-links.mjs" },
    { name: "Check generated titles", run: "bun docs/scripts/check-generated-titles.mjs" },
    { name: "Build docs", run: `bun run --cwd ${DOCS_BUILD_ROOT}/site build` },
    { name: "Check generated links", run: `bun run --cwd ${DOCS_BUILD_ROOT}/site check-links` },
  ],
  artifactPath: `${DOCS_BUILD_ROOT}/dist`,
} as const;

/** Local tasks that must pass before the release commit and tag are created. */
export const RELEASE_VALIDATION_TASKS = [
  "test",
  "docs:check-source",
  "docs:check-readmes",
] as const;
