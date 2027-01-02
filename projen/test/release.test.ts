import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, describe, it } from "node:test";

import {
  readWorkflow,
  workflowStep as step,
  workflowTrigger,
  type WorkflowDefinition,
} from "./workflow.ts";
import { BUN_VERSION } from "../src/bun-workflow.ts";
import { DBXToolsNodeProject } from "../src/project-js.ts";
import { DBXToolsPythonWorkspace } from "../src/project-py.ts";

let outdir: string;
let release: WorkflowDefinition;

before(() => {
  process.env.PROJEN_DISABLE_POST = "1";
  outdir = mkdtempSync(join(tmpdir(), "release-"));
  const project = new DBXToolsNodeProject({
    name: "release-fixture",
    outdir,
    github: true,
    releaseSetupSteps: [
      {
        name: "Setup Python",
        uses: "actions/setup-python@v6",
        with: { "python-version": "3.11" },
      },
      {
        name: "Install CLI documentation parser",
        run: "python -m pip install -r docs/requirements.txt",
      },
    ],
    releaseDocs: {
      siteUrl: "https://docs.example.com",
      base: "/fixture/",
      prepareSteps: [
        { name: "Validate public source documentation", run: "bun tools/check-docs.ts" },
        { name: "Generate docs from READMEs", run: "bun tools/sync-docs.ts" },
      ],
      buildSteps: [
        { name: "Generate API docs", run: "bun tools/api-docs.ts" },
        { name: "Check generated titles", run: "bun tools/check-titles.ts" },
      ],
      artifactPath: "custom-site/dist",
    },
    releaseValidationTasks: ["docs:check-source", "docs:check-readmes"],
  });
  project.synth();
  release = readWorkflow(outdir, "release");
});

after(() => {
  delete process.env.PROJEN_DISABLE_POST;
  rmSync(outdir, { recursive: true, force: true });
});

describe("unified release workflow", () => {
  it("builds and publishes directly from annotated main tags", () => {
    assert.equal(release.name, "release");
    assert.equal(release["run-name"], "release ${{ github.ref_name }}");
    assert.deepEqual(workflowTrigger<{ tags: string[] }>(release, "push"), { tags: ["v*"] });
    assert.equal("release" in release.on, false);
    assert.equal("workflow_dispatch" in release.on, false);
    assert.deepEqual(release.concurrency, {
      group: "release",
      "cancel-in-progress": false,
    });
    for (const name of ["publish-node", "deploy-docs"] as const) {
      assert.match(release.jobs[name]?.if ?? "", /always\(\) && !cancelled\(\)/);
    }
    assert.equal(release.jobs["verify-publications"], undefined);
    assert.deepEqual(release.permissions, { contents: "read" });

    const verifyJob = release.jobs["validate-release"]!;
    assert.deepEqual(verifyJob.permissions, { contents: "read" });
    assert.equal(verifyJob.env?.ONNXRUNTIME_NODE_INSTALL, "skip");
    assert.equal(step(verifyJob, "Checkout release source").with?.["fetch-depth"], 0);
    assert.equal(step(verifyJob, "Install dependencies").run, "bun install --frozen-lockfile");
    const verify = step(verifyJob, "Verify release context");
    assert.equal(verify.env?.RELEASE_TAG, "${{ github.ref_name }}");
    assert.ok(verify.run?.includes("tasks/release-version.ts"));
    assert.equal(
      verifyJob.steps.some((candidate) => candidate.name === "Verify generated sources"),
      false,
    );
    assert.equal(step(verifyJob, "Verify workspace versions").run, "bun run version:check");
    assert.match(step(verifyJob, "Setup bun").uses ?? "", /^oven-sh\/setup-bun@/);
    assert.deepEqual(step(verifyJob, "Setup bun").with, { "bun-version": BUN_VERSION });
    const names = verifyJob.steps.map((candidate) => candidate.name);
    assert.ok(
      names.indexOf("Install CLI documentation parser") <
        names.indexOf("Validate docs:check-readmes"),
    );
    const npmBuild = release.jobs["build-npm"]!;
    assert.equal(npmBuild.needs, "validate-release");
    assert.equal(step(npmBuild, "Cache Bun installs").uses, "actions/cache@v4");
    assert.ok(step(npmBuild, "Build npm archives").run?.includes("--output .release/npm"));
    assert.ok(step(npmBuild, "Build npm archives").run?.includes("bun run compile"));
    assert.ok(step(npmBuild, "Build npm archives").run?.includes("--skip-compile"));
    assert.ok(
      step(npmBuild, "Build npm archives").run?.includes("--outfile=.release/npm/publish-npm.mjs"),
    );
    assert.equal(step(npmBuild, "Upload npm archives").with?.name, "release-npm");
    assert.equal(
      verifyJob.steps.some((candidate) => candidate.name === "Setup uv"),
      false,
    );
    assert.ok(verify.run?.includes('test "$(git cat-file -t "$RELEASE_TAG")" = "tag"'));
    assert.ok(verify.run?.includes('test "$(git rev-parse HEAD)" = "$RELEASE_SHA"'));
    assert.ok(verify.run?.includes('test "$(git rev-parse "origin/main")" = "$RELEASE_SHA"'));
    assert.equal(
      verifyJob.steps.some((candidate) => candidate.name === "Build and upload release artifacts"),
      false,
    );
    assert.deepEqual(
      ["build-npm", "build-python", "build-docs"].map((name) => release.jobs[name]?.needs),
      ["validate-release", "validate-release", "validate-release"],
    );
  });

  it("publishes npm through the shared authenticated driver", () => {
    const job = release.jobs["publish-node"]!;
    assert.ok(job.if?.includes("needs['build-npm'].result == 'success'"));
    assert.deepEqual(job.permissions, { contents: "read", "id-token": "write" });
    assert.equal(job.env?.BUN_VERSION, undefined);
    assert.deepEqual(step(job, "Setup Bun").with, { "bun-version": BUN_VERSION });
    assert.deepEqual(step(job, "Setup Node.js").with, {
      "node-version": "24",
      "registry-url": "https://registry.npmjs.org",
      "package-manager-cache": false,
    });
    assert.equal(step(job, "Install npm CLI").run, "npm install --global npm@11.4.2");
    assert.equal(job.needs, "build-npm");
    for (const name of ["Install dependencies", "Checkout release commit"]) {
      assert.equal(
        job.steps.some((candidate) => candidate.name === name),
        false,
      );
    }
    assert.deepEqual(step(job, "Download npm archives").with, {
      name: "release-npm",
      path: ".release/npm",
    });
    assert.equal(
      job.steps.some((candidate) => candidate.name === "Checkout npm recovery automation"),
      false,
    );

    assert.equal(
      job.steps.some((candidate) => candidate.name === "Download approved npm archives"),
      false,
    );
    const publish = step(job, "Publish npm workspace");
    assert.equal(publish.env?.NODE_AUTH_TOKEN, "${{ secrets.NPM_TOKEN }}");
    assert.equal(publish.env?.NPM_CONFIG_PROVENANCE, "true");
    assert.equal(publish.env?.ACCEPT_STAGED, undefined);
    assert.equal(publish.env?.NPM_BOOTSTRAP, undefined);
    assert.equal(publish.env?.DRY_RUN, undefined);
    assert.ok(publish.run?.includes(".release/npm/publish-npm.mjs --directory .release/npm"));
    assert.equal(publish.env?.RELEASE_VERSION, "${{ needs['build-npm'].outputs.release_version }}");
    assert.doesNotMatch(publish.run ?? "", /release-automation|ACCEPT_STAGED/);
  });

  it("builds and selectively deploys docs in the same workflow", () => {
    const build = release.jobs["build-docs"]!;
    assert.match(build.if ?? "", /outputs\.docs == 'true'/);
    assert.equal(build.needs, "validate-release");
    assert.deepEqual(build.permissions, { contents: "read" });
    assert.equal(build.env?.DOCS_SITE_URL, "https://docs.example.com");
    assert.equal(build.env?.DOCS_BASE, "/fixture/");
    const stepNames = build.steps.map((candidate) => candidate.name);
    assert.equal(step(build, "Setup Python").uses, "actions/setup-python@v6");
    assert.ok(
      stepNames.indexOf("Validate public source documentation") <
        stepNames.indexOf("Generate docs from READMEs"),
    );
    assert.ok(stepNames.indexOf("Generate API docs") < stepNames.indexOf("Check generated titles"));
    assert.equal(step(build, "Upload Pages artifact").uses, "actions/upload-pages-artifact@v4");
    assert.deepEqual(step(build, "Upload Pages artifact").with, {
      path: "custom-site/dist",
    });

    const deploy = release.jobs["deploy-docs"]!;
    assert.deepEqual(deploy.needs, ["build-docs", "publish-node"]);
    assert.ok(deploy.if?.includes("needs['publish-node'].result == 'success'"));
    assert.doesNotMatch(deploy.if ?? "", /verify-publications/);
    assert.deepEqual(deploy.environment, {
      name: "github-pages",
      url: "${{ steps.deployment.outputs.page_url || steps.deployment_retry.outputs.page_url }}",
    });
    assert.deepEqual(deploy.permissions, { pages: "write", "id-token": "write" });
    const firstDeploy = step(deploy, "Deploy to GitHub Pages");
    assert.equal(firstDeploy.uses, "actions/deploy-pages@v4");
    assert.equal(firstDeploy["continue-on-error"], true);
    const retryDeploy = step(deploy, "Retry GitHub Pages deployment");
    assert.equal(retryDeploy.uses, "actions/deploy-pages@v4");
    assert.equal(retryDeploy.if, "${{ steps.deployment.outcome == 'failure' }}");

    assert.equal(release.jobs["publish-github-release"], undefined);
  });

  it("generates an opt-in manual docs workflow from the release docs definition", () => {
    const docsOutdir = mkdtempSync(join(tmpdir(), "release-docs-"));
    try {
      const project = new DBXToolsNodeProject({
        name: "manual-docs-fixture",
        outdir: docsOutdir,
        github: true,
        defaultTagMixins: false,
        releaseDocs: {
          siteUrl: "https://docs.example.com",
          base: "/fixture/",
          manualDeploy: true,
          prepareSteps: [{ name: "Prepare docs", run: "bun tools/prepare-docs.ts" }],
          buildSteps: [{ name: "Build docs", run: "bun tools/build-docs.ts" }],
          artifactPath: "custom-site/dist",
        },
      });
      project.synth();

      const releaseWorkflow = readWorkflow(docsOutdir, "release");
      const docsWorkflow = readWorkflow(docsOutdir, "docs");
      assert.deepEqual(workflowTrigger(docsWorkflow, "workflow_dispatch"), {});
      assert.deepEqual(docsWorkflow.permissions, { contents: "read" });
      assert.deepEqual(docsWorkflow.concurrency, {
        group: "docs",
        "cancel-in-progress": false,
      });

      const build = docsWorkflow.jobs["build-docs"]!;
      assert.deepEqual(build.permissions, { contents: "read" });
      assert.equal(build.env?.DOCS_SITE_URL, "https://docs.example.com");
      assert.equal(build.env?.DOCS_BASE, "/fixture/");
      assert.equal(step(build, "Checkout documentation source").with?.ref, "main");
      assert.equal(step(build, "Install dependencies").run, "bun install --frozen-lockfile");

      const releaseBuild = releaseWorkflow.jobs["build-docs"]!;
      for (const name of ["Prepare docs", "Build docs", "Upload Pages artifact"]) {
        const manualStep = step(build, name);
        const releaseStep = step(releaseBuild, name);
        assert.equal(manualStep.run, releaseStep.run);
        assert.equal(manualStep.uses, releaseStep.uses);
        assert.deepEqual(manualStep.with, releaseStep.with);
      }

      const deploy = docsWorkflow.jobs["deploy-docs"]!;
      assert.equal(deploy.needs, "build-docs");
      assert.deepEqual(deploy.permissions, { pages: "write", "id-token": "write" });
      assert.equal(step(deploy, "Deploy to GitHub Pages").uses, "actions/deploy-pages@v4");
      assert.equal(step(deploy, "Retry GitHub Pages deployment").uses, "actions/deploy-pages@v4");
    } finally {
      rmSync(docsOutdir, { recursive: true, force: true });
    }
  });

  it("contains no cross-workflow handoff", () => {
    assert.equal("repository_dispatch" in release.on, false);
    assert.equal("workflow_run" in release.on, false);
    for (const file of ["node-release.yml", "python-release.yml", "docs.yml"]) {
      assert.equal(existsSync(join(outdir, ".github", "workflows", file)), false);
    }
  });
});

describe("release task contracts", () => {
  it("exposes pure bump, version check, publication verification, and direct release tasks", () => {
    const tasks = JSON.parse(readFileSync(join(outdir, ".projen/tasks.json"), "utf8")) as {
      tasks: Record<string, { steps?: Array<{ execArgs?: string[] }> }>;
    };
    assert.deepEqual(tasks.tasks.bump?.steps?.[0]?.execArgs, [
      "bun",
      "node_modules/@dbx-tools/projen/tasks/bump.ts",
    ]);
    assert.deepEqual(tasks.tasks["version:check"]?.steps?.[0]?.execArgs, [
      "bun",
      "node_modules/@dbx-tools/projen/tasks/version-check.ts",
    ]);
    assert.deepEqual(tasks.tasks["release:verify-publications"]?.steps?.[0]?.execArgs, [
      "bun",
      "node_modules/@dbx-tools/projen/tasks/verify-publications.ts",
    ]);
    assert.deepEqual(tasks.tasks.release?.steps?.[0]?.execArgs?.slice(0, 6), [
      "bun",
      "node_modules/@dbx-tools/projen/tasks/release.ts",
      "--prefix",
      "v",
      "--branch",
      "main",
    ]);
  });

  it("compiles before projecting publish configuration into archives", () => {
    const driver = readFileSync(join(import.meta.dirname, "..", "tasks", "publish.ts"), "utf8");
    const compile = driver.indexOf('["run", "compile"]');
    assert.ok(compile > driver.indexOf("clearCompiledPublishOutput(\n"));
    assert.ok(compile < driver.indexOf("const archive = packNpmPackage("));
    assert.doesNotMatch(driver, /applyPublishConfig\(manifestPath\)/);
    assert.doesNotMatch(driver, /split\(":"\)/);
    assert.doesNotMatch(driver, /publishNpmArchives\(/);
    assert.doesNotMatch(driver, /compiled\.flatMap\(\(pkg\) => \["--filter", pkg\.name\]\)/);
    assert.doesNotMatch(driver, /runAsync\(dir, "bun", \["publish", \.\.\.publishArgs\]/);
    assert.doesNotMatch(driver, /restoreManifestMode|chmodSync|lstatSync/);
    const publisher = readFileSync(
      join(import.meta.dirname, "..", "src", "npm-release.ts"),
      "utf8",
    );
    assert.match(publisher, /"npm",\s*\[[\s\S]*"publish",[\s\S]*archive/);
    assert.match(publisher, /"--ignore-scripts"/);
    assert.match(publisher, /\["--access", identity\.access\]/);
  });

  it("publishes reviewed versions without repairing manifests", () => {
    const driver = readFileSync(join(import.meta.dirname, "..", "tasks", "publish.ts"), "utf8");
    assert.doesNotMatch(driver, /--stamp-only|pm", "pkg", "set/);
    assert.ok(driver.includes("workspace manifests do not match release ${version}; run projen"));
    assert.doesNotMatch(driver, /bun\.lock|lockfileMatchesManifestVersions/);
  });
});

interface AssetFixtureOptions {
  readonly releaseAssets?: boolean;
  readonly nodeRelease?: boolean;
  readonly python?: boolean;
}

/** Synthesize a release fixture and return its workflow and task manifest. */
function assetFixture({ releaseAssets, nodeRelease, python }: AssetFixtureOptions) {
  const directory = mkdtempSync(join(tmpdir(), "release-assets-"));
  try {
    const project = new DBXToolsNodeProject({
      name: "fixture",
      outdir: directory,
      github: true,
      defaultTagMixins: false,
      repository: "https://github.com/example/fixture.git",
      releaseAssets,
      nodeRelease,
      releaseValidationTasks: ["docs:check-source"],
      releaseDocs: {
        siteUrl: "https://docs.example.com",
        prepareSteps: [],
        buildSteps: [],
        artifactPath: "site/dist",
      },
    });
    if (python) {
      new DBXToolsPythonWorkspace(project, {
        packages: [
          { directory: "core", description: "Fixture core" },
          { directory: "app", description: "Fixture app", internalDependencies: ["core"] },
        ],
        release: true,
      });
    }
    project.synth();
    const manifest = JSON.parse(readFileSync(join(directory, ".projen/tasks.json"), "utf8")) as {
      tasks: Record<
        string,
        { steps?: Array<{ execArgs?: string[]; receiveArgs?: boolean }> } | undefined
      >;
    };
    return { workflow: readWorkflow(directory), tasks: manifest.tasks };
  } finally {
    rmSync(directory, { recursive: true, force: true });
  }
}

const validated = "needs['validate-release']";
const toolCall =
  'bun .release/tools/release-assets.mjs --version "$RELEASE_VERSION" --tag "$RELEASE_TAG" "${options[@]}"';

function writeScopes(workflow: WorkflowDefinition): string[] {
  return Object.entries(workflow.jobs)
    .filter(([, job]) => job.permissions?.contents === "write")
    .map(([name]) => name);
}

describe("release assets", () => {
  it("is off by default", () => {
    const { workflow, tasks } = assetFixture({ python: true });
    assert.equal(workflow.jobs["release-assets"], undefined);
    assert.equal(tasks["release:assets"], undefined);
    assert.deepEqual(writeScopes(workflow), []);
    assert.doesNotMatch(JSON.stringify(workflow), /release-assets|release-tools/);
  });

  it("bundles the tool in validation and adds the release:assets task", () => {
    const { workflow, tasks } = assetFixture({ releaseAssets: true, python: true });
    const [bundle, upload] = workflow.jobs["validate-release"]!.steps.slice(-2);
    assert.equal(bundle?.name, "Bundle release asset tool");
    assert.equal(
      bundle?.run,
      "bun build node_modules/@dbx-tools/projen/tasks/release-assets.ts --target=bun --outfile=.release/tools/release-assets.mjs",
    );
    assert.deepEqual(upload?.with, {
      name: "release-tools",
      path: ".release/tools",
      "if-no-files-found": "error",
    });
    assert.deepEqual(tasks["release:assets"]?.steps?.[0]?.execArgs, [
      "bun",
      "node_modules/@dbx-tools/projen/tasks/release-assets.ts",
    ]);
    assert.equal(tasks["release:assets"]?.steps?.[0]?.receiveArgs, true);
  });

  it("waits for every selected publisher of both ecosystems", () => {
    const { workflow } = assetFixture({ releaseAssets: true, python: true });
    const job = workflow.jobs["release-assets"]!;
    assert.deepEqual(job.needs, [
      "validate-release",
      "build-npm",
      "build-python",
      "publish-node",
      "publish-pypi-core",
      "publish-pypi-app",
    ]);
    assert.equal(
      job.if,
      "${{ always() && !cancelled() && " +
        [
          `${validated}.result == 'success'`,
          `${validated}.outputs.npm == 'true' || ${validated}.outputs.pypi == 'true'`,
          `${validated}.outputs.npm != 'true' || needs['publish-node'].result == 'success'`,
          `${validated}.outputs.pypi != 'true' || needs['publish-pypi-core'].result == 'success'`,
          `${validated}.outputs.pypi != 'true' || needs['publish-pypi-app'].result == 'success'`,
        ]
          .map((condition) => `(${condition})`)
          .join(" && ") +
        " }}",
    );
    assert.deepEqual(job.permissions, { contents: "write" });
    assert.deepEqual(workflow.permissions, { contents: "read" });
    assert.deepEqual(writeScopes(workflow), ["release-assets"]);
    assert.equal(job["timeout-minutes"], 15);
    assert.deepEqual(job.env, { CI: "true" });
  });

  it("only downloads artifacts and runs the bundled tool", () => {
    const { workflow } = assetFixture({ releaseAssets: true, python: true });
    const job = workflow.jobs["release-assets"]!;
    assert.deepEqual(
      job.steps.map((candidate) => candidate.name),
      [
        "Download release-tools",
        "Download release-npm",
        "Download release-python-core",
        "Download release-python-app",
        "Setup Bun",
        "Attach release assets",
      ],
    );
    assert.doesNotMatch(
      JSON.stringify(job.steps),
      /checkout|bun install|compile|bun pm pack|publish\.ts|publish-python|uv build/,
    );
    assert.deepEqual(step(job, "Download release-tools").with, {
      name: "release-tools",
      path: ".release/tools",
    });
    assert.deepEqual(step(job, "Download release-npm").with, {
      name: "release-npm",
      path: ".release/npm",
    });
    assert.equal(
      step(job, "Download release-npm").if,
      `\${{ ${validated}.outputs.npm == 'true' }}`,
    );
    for (const directory of ["core", "app"]) {
      const download = step(job, `Download release-python-${directory}`);
      assert.deepEqual(download.with, {
        name: `release-python-${directory}`,
        path: `.release/python/${directory}`,
      });
      assert.equal(download.if, `\${{ ${validated}.outputs.pypi == 'true' }}`);
    }
    assert.deepEqual(step(job, "Setup Bun"), step(workflow.jobs["publish-node"]!, "Setup Bun"));
    const attach = step(job, "Attach release assets");
    assert.deepEqual(attach.env, {
      RELEASE_VERSION: `\${{ ${validated}.outputs.release_version }}`,
      RELEASE_TAG: `\${{ ${validated}.outputs.release_tag }}`,
      PUBLISH_NPM: `\${{ ${validated}.outputs.npm }}`,
      PUBLISH_PYPI: `\${{ ${validated}.outputs.pypi }}`,
      FIRST_BUILD: `\${{ (${validated}.outputs.npm != 'true' || needs['build-npm'].outputs.build_attempt == '1') && (${validated}.outputs.pypi != 'true' || needs['build-python'].outputs.build_attempt == '1') }}`,
      GH_TOKEN: "${{ github.token }}",
      GH_REPO: "${{ github.repository }}",
    });
    assert.deepEqual(attach.run?.split("\n"), [
      "options=()",
      'if [ "$PUBLISH_NPM" = "true" ]; then options+=(--npm-directory .release/npm); fi',
      'if [ "$PUBLISH_PYPI" = "true" ]; then options+=(--pypi-directory .release/python); fi',
      'if [ "$FIRST_BUILD" = "true" ]; then options+=(--allow-unserved); fi',
      toolCall,
    ]);
  });

  it("leaves documentation deployment unchanged", () => {
    const enabled = assetFixture({ releaseAssets: true, python: true });
    const disabled = assetFixture({ python: true });
    assert.deepEqual(enabled.workflow.jobs["deploy-docs"], disabled.workflow.jobs["deploy-docs"]);
  });

  it("covers only npm without Python publishers", () => {
    const job = assetFixture({ releaseAssets: true }).workflow.jobs["release-assets"]!;
    assert.deepEqual(job.needs, ["validate-release", "build-npm", "publish-node"]);
    assert.match(job.if ?? "", /outputs\.npm == 'true'/);
    assert.doesNotMatch(JSON.stringify(job), /pypi|python|PYPI/);
  });

  it("covers only Python without Node publication", () => {
    const { workflow } = assetFixture({ releaseAssets: true, nodeRelease: false, python: true });
    const job = workflow.jobs["release-assets"]!;
    assert.deepEqual(job.needs, [
      "validate-release",
      "build-python",
      "publish-pypi-core",
      "publish-pypi-app",
    ]);
    assert.doesNotMatch(JSON.stringify(job), /npm|publish-node/);
  });

  it("generates no job without a registry publisher", () => {
    const { workflow } = assetFixture({ releaseAssets: true, nodeRelease: false });
    assert.equal(workflow.jobs["release-assets"], undefined);
    assert.deepEqual(writeScopes(workflow), []);
  });
});

describe("optional Node release stage", () => {
  it("rejects publication configuration when release mode is disabled", () => {
    const disabledOutdir = mkdtempSync(join(tmpdir(), "release-conflict-"));
    try {
      assert.throws(
        () =>
          new DBXToolsNodeProject({
            name: "release-conflict",
            outdir: disabledOutdir,
            releaseMode: "disabled",
            nodeRelease: false,
          }),
        /cannot be combined/,
      );
      assert.throws(
        () =>
          new DBXToolsNodeProject({
            name: "release-conflict",
            outdir: disabledOutdir,
            releaseMode: "disabled",
            releaseAssets: true,
          }),
        /cannot be combined/,
      );
    } finally {
      rmSync(disabledOutdir, { recursive: true, force: true });
    }
  });

  it("can be omitted while retaining context verification", () => {
    const disabledOutdir = mkdtempSync(join(tmpdir(), "release-disabled-"));
    try {
      const project = new DBXToolsNodeProject({
        name: "disabled-release-fixture",
        outdir: disabledOutdir,
        github: true,
        nodeRelease: false,
      });
      project.synth();
      const workflow = readWorkflow(disabledOutdir, "release");
      assert.ok(workflow.jobs["validate-release"]);
      assert.ok(workflow.jobs["build-python"]);
      assert.equal(workflow.jobs["build-npm"], undefined);
      assert.equal(workflow.jobs["publish-node"], undefined);
      assert.equal(workflow.jobs["verify-publications"], undefined);
      assert.equal(workflow.jobs["build-docs"], undefined);
    } finally {
      rmSync(disabledOutdir, { recursive: true, force: true });
    }
  });

  it("omits repository title policy when disabled", () => {
    const disabledOutdir = mkdtempSync(join(tmpdir(), "title-policy-disabled-"));
    try {
      const project = new DBXToolsNodeProject({
        name: "disabled-title-policy",
        outdir: disabledOutdir,
        github: true,
        buildWorkflow: true,
        githubOptions: { pullRequestLint: false },
      });
      project.synth();
      assert.equal(
        existsSync(join(disabledOutdir, ".github/workflows/pull-request-lint.yml")),
        false,
      );
    } finally {
      rmSync(disabledOutdir, { recursive: true, force: true });
    }
  });

  it("can disable the unified release surface entirely", () => {
    const disabledOutdir = mkdtempSync(join(tmpdir(), "release-mode-disabled-"));
    try {
      const project = new DBXToolsNodeProject({
        name: "disabled-release-surface",
        outdir: disabledOutdir,
        github: true,
        releaseMode: "disabled",
      });
      project.synth();
      const tasks = JSON.parse(
        readFileSync(join(disabledOutdir, ".projen/tasks.json"), "utf8"),
      ) as {
        tasks: Record<string, unknown>;
      };

      assert.equal(tasks.tasks.release, undefined);
      assert.equal(tasks.tasks.bump, undefined);
      assert.equal(tasks.tasks["version:check"], undefined);
      assert.equal(existsSync(join(disabledOutdir, ".github/workflows/release.yml")), false);
    } finally {
      rmSync(disabledOutdir, { recursive: true, force: true });
    }
  });

  it("generates one fixed-version promotion workflow for Node-only roots", () => {
    const fixedOutdir = mkdtempSync(join(tmpdir(), "release-fixed-node-"));
    try {
      writeFileSync(join(fixedOutdir, "VERSION"), "1.2.3\n");
      const project = new DBXToolsNodeProject({
        name: "fixed-release-fixture",
        outdir: fixedOutdir,
        github: true,
        buildWorkflow: true,
        defaultTagMixins: false,
        releaseDocs: {
          siteUrl: "https://docs.example.com",
          base: "/",
          prepareSteps: [],
          buildSteps: [],
          artifactPath: "site/dist",
        },
      });
      project.synth();

      const workflow = readWorkflow(fixedOutdir);
      assert.ok(workflow.jobs["validate-release"]);
      assert.equal(workflow.jobs["publish-node"]?.needs, "build-npm");
      assert.equal(workflow.jobs["build-docs"]?.env?.DOCS_SITE_URL, "https://docs.example.com");
      assert.equal(workflow.jobs["build-docs"]?.env?.DOCS_BASE, "/");
      assert.deepEqual(workflow.jobs["deploy-docs"]?.needs, ["build-docs", "publish-node"]);
      assert.equal("release-please" in workflow.jobs, false);
      assert.equal("release-plan" in workflow.jobs, false);
      assert.equal("publish-github-release" in workflow.jobs, false);
      const tasks = JSON.parse(readFileSync(join(fixedOutdir, ".projen/tasks.json"), "utf8")) as {
        tasks: Record<string, { steps?: Array<{ execArgs?: string[] }> }>;
      };
      assert.equal(
        tasks.tasks.release?.steps?.[0]?.execArgs?.[1],
        "node_modules/@dbx-tools/projen/tasks/release.ts",
      );
      const build = readWorkflow(fixedOutdir, "build");
      assert.ok(workflowTrigger(build, "pull_request"));
    } finally {
      rmSync(fixedOutdir, { recursive: true, force: true });
    }
  });
});
