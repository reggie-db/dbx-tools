/**
 * Unified annotated-tag release workflow generation.
 *
 * Projen supports tag triggers, but its Release still runs a version bump and
 * Publisher uses Publib's ecosystem-specific artifact layout. This repository
 * instead creates one reviewed `VERSION` commit and annotated `v*` tag locally,
 * requires that tag to equal `origin/main`, and builds npm, Python, and
 * documentation artifacts once before isolated publication jobs download them.
 * Projen's GitHub Releases are omitted; the optional `releaseAssets` job attaches
 * the already published package files to a GitHub release. `DBXToolsRelease`
 * therefore remains separate while native workflow and project primitives own
 * the YAML model and setup steps.
 */
import { dedent } from "@dbx-tools/shared-core";
import { Component, github } from "projen";
import { GithubWorkflow } from "projen/lib/github";
import { JobPermission, type Job, type JobStep } from "projen/lib/github/workflows-model";
import { BUN_VERSION } from "./bun-workflow.ts";
import { projectReleaseBranch, taskCommand, type DBXToolsJavaScriptProject } from "./project-js.ts";
import {
  PUBLIC_NPM_REGISTRY_URL,
  RELEASE_INSTALL_ENV,
  RELEASE_WORKFLOW_FILE,
} from "./release-context.ts";
import type { ReleaseStepSelection } from "./release-options.ts";

/** Node.js version used by release build and documentation jobs. */
export const NODE_VERSION = "24";
/** Exact uv version installed in Python workflow jobs. */
export const UV_VERSION = "0.11.28";
const NPM_VERSION = "11.4.2";
/** Job that verifies the tagged source and runs optional release validation. */
export const RELEASE_VALIDATION_JOB = "validate-release";
/** Job that builds the npm publication artifacts. */
export const NPM_BUILD_JOB = "build-npm";
/** Job that builds the Python publication artifacts. */
export const PYTHON_BUILD_JOB = "build-python";
/** Job that builds the documentation artifact. */
export const DOCS_BUILD_JOB = "build-docs";
const NODE_PUBLISH_JOB = "publish-node";
const PYPI_PUBLISH_JOB_PREFIX = "publish-pypi-";
const RELEASE_ASSETS_JOB = "release-assets";
const RELEASE_ASSETS_TASK = "release-assets.ts";
const releaseAssetWorkflows = new WeakSet<GithubWorkflow>();
const releaseTagPrefixes = new WeakMap<DBXToolsJavaScriptProject, string>();
const releaseWorkflows = new WeakMap<DBXToolsJavaScriptProject, GithubWorkflow>();
const docsWorkflows = new WeakMap<DBXToolsJavaScriptProject, GithubWorkflow>();

/** GitHub Pages configuration included in the unified release workflow. */
export interface ReleaseDocsOptions {
  readonly siteUrl: string;
  readonly base?: string;
  /** Generate a workflow-dispatch-only documentation deployment workflow. */
  readonly manualDeploy?: boolean;
  /** Documentation generation steps run in the shared release build after validation. */
  readonly prepareSteps: readonly JobStep[];
  /** Repository-defined documentation build and validation steps. */
  readonly buildSteps: readonly JobStep[];
  /** Directory uploaded as the GitHub Pages artifact. */
  readonly artifactPath: string;
}

/** Options for {@link DBXToolsRelease}. */
export interface DBXToolsReleaseOptions {
  /** Git tag prefix. Defaults to `v`. */
  readonly tagPrefix?: string;
  /** Omit normal npm workspace publication while retaining other release jobs. */
  readonly nodeRelease?: boolean;
  /**
   * Attach the published package files to the GitHub release after every selected
   * registry publisher succeeds. Defaults to `false`.
   */
  readonly releaseAssets?: boolean;
  /** Build and deploy generated documentation through GitHub Pages. */
  readonly docs?: ReleaseDocsOptions;
  /**
   * Repository task names run locally on the merged candidate before remote
   * release side effects, and optionally in tag CI after VERSION verification.
   */
  readonly validationTasks?: readonly string[];
  /** Repository prerequisites installed before release validation and artifact builds. */
  readonly setupSteps?: readonly JobStep[];
}

/** Locate the unified workflow when release generation is enabled. */
export function tryReleaseWorkflow(project: DBXToolsJavaScriptProject): GithubWorkflow | undefined {
  return releaseWorkflows.get(project);
}

/** Locate the manual documentation workflow when enabled. */
export function tryDocsWorkflow(project: DBXToolsJavaScriptProject): GithubWorkflow | undefined {
  return docsWorkflows.get(project);
}

/** Tag pattern accepted by the unified release workflow. */
export function releaseTagPattern(project: DBXToolsJavaScriptProject): string {
  const prefix = releaseTagPrefixes.get(project);
  if (!prefix) throw new Error("Release workflow is not configured");
  return `${prefix}*`;
}

/** Run a release job after all explicit prerequisite results succeed. */
export function releaseCondition(prerequisites: readonly string[] = []): string {
  if (prerequisites.length === 0) return "${{ success() }}";
  return `\${{ always() && !cancelled() && ${prerequisites.map((condition) => `(${condition})`).join(" && ")} }}`;
}

/** Gate validation steps using the per-run selection emitted by release context verification. */
export function releaseValidationSteps(
  flag: keyof ReleaseStepSelection,
  steps: readonly JobStep[],
): JobStep[] {
  return steps.map((step) => ({
    ...step,
    if: `\${{ success() && steps.release.outputs.${flag} == 'true'${step.if ? ` && (${step.if.replace(/^\s*\$\{\{\s*|\s*\}\}\s*$/g, "")})` : ""} }}`,
  }));
}

/** Cache Bun's immutable package downloads between release jobs. */
function bunInstallCacheStep(): JobStep {
  return {
    name: "Cache Bun installs",
    uses: "actions/cache@v4",
    with: {
      path: "~/.bun/install/cache",
      key: "${{ runner.os }}-bun-${{ hashFiles('bun.lock') }}",
      "restore-keys": "${{ runner.os }}-bun-",
    },
  };
}

function bunSetupStep(): JobStep {
  return {
    name: "Setup Bun",
    uses: github.ActionRefs.OVEN_SH_SETUP_BUN,
    with: { "bun-version": BUN_VERSION },
  };
}

/** Artifact-only publication runtime and npm authentication; no workspace installation. */
export function nodeReleaseSetupSteps(): readonly JobStep[] {
  return [
    bunSetupStep(),
    {
      name: "Setup Node.js",
      uses: github.ActionRefs.ACTIONS_SETUP_NODE,
      with: {
        "node-version": NODE_VERSION,
        "registry-url": PUBLIC_NPM_REGISTRY_URL,
        "package-manager-cache": false,
      },
    },
    { name: "Install npm CLI", run: `npm install --global npm@${NPM_VERSION}` },
  ];
}

/** Install uv through the Python runtime already configured for the workflow job. */
export function uvSetupStep(): JobStep {
  return {
    name: "Setup uv",
    run: `python -m pip install --disable-pip-version-check --no-deps uv==${UV_VERSION}`,
  };
}

const DOCS_JOB = "deploy-docs";
const DOCS_WORKFLOW_FILE = "docs.yml";

function docsEnvironment(options: ReleaseDocsOptions): Record<string, string> {
  return {
    DOCS_SITE_URL: options.siteUrl,
    DOCS_BASE: options.base ?? "/",
  };
}

function docsBuildSteps(options: ReleaseDocsOptions): JobStep[] {
  return [
    ...options.prepareSteps,
    ...options.buildSteps,
    {
      name: "Upload Pages artifact",
      uses: "actions/upload-pages-artifact@v4",
      with: { path: options.artifactPath },
    },
  ];
}

function docsDeployJob(needs: readonly string[], condition?: string): Job {
  return {
    ...(condition ? { if: condition } : {}),
    needs: [...needs],
    environment: {
      name: "github-pages",
      url: "${{ steps.deployment.outputs.page_url || steps.deployment_retry.outputs.page_url }}",
    },
    runsOn: ["ubuntu-latest"],
    permissions: { pages: JobPermission.WRITE, idToken: JobPermission.WRITE },
    timeoutMinutes: 15,
    steps: [
      {
        name: "Deploy to GitHub Pages",
        id: "deployment",
        uses: "actions/deploy-pages@v4",
        continueOnError: true,
      },
      {
        name: "Retry GitHub Pages deployment",
        id: "deployment_retry",
        if: "${{ steps.deployment.outcome == 'failure' }}",
        uses: "actions/deploy-pages@v4",
      },
    ],
  };
}

function publicationRegistryJobs(workflow: GithubWorkflow): string[] {
  return Object.keys(workflow.jobs).filter(
    (name) => name === NODE_PUBLISH_JOB || name.startsWith(PYPI_PUBLISH_JOB_PREFIX),
  );
}

function publisherPrerequisites(registryJobs: readonly string[]): string[] {
  return registryJobs.map(
    (name) => `(needs['${name}'].result == 'success' || needs['${name}'].result == 'skipped')`,
  );
}

/** Bundle the asset tool while dependencies are installed, for the checkout-free release job. */
function releaseAssetToolSteps(): JobStep[] {
  return [
    {
      name: "Bundle release asset tool",
      run: `bun build ${taskCommand(RELEASE_ASSETS_TASK)[1]} --target=bun --outfile=.release/tools/release-assets.mjs`,
    },
    {
      name: "Upload release asset tool",
      uses: github.ActionRefs.ACTIONS_UPLOAD_ARTIFACT,
      with: { name: "release-tools", path: ".release/tools", "if-no-files-found": "error" },
    },
  ];
}

/**
 * Attach the already published files to the GitHub release. An ecosystem that the
 * run selects must have succeeded in every registry job, because a failed build
 * leaves its publishers `skipped`. Files from the first build are the ones the
 * publishers uploaded, so the tool may attach them before a registry serves them.
 */
function releaseAssetsJob(registryJobs: readonly string[]): Job {
  const pypiJobs = registryJobs.filter((name) => name.startsWith(PYPI_PUBLISH_JOB_PREFIX));
  const ecosystems = [
    {
      flag: "npm",
      variable: "PUBLISH_NPM",
      buildJob: NPM_BUILD_JOB,
      publishJobs: registryJobs.filter((name) => name === NODE_PUBLISH_JOB),
      directoryOption: "--npm-directory .release/npm",
      artifacts: [{ name: "release-npm", path: ".release/npm" }],
    },
    {
      flag: "pypi",
      variable: "PUBLISH_PYPI",
      buildJob: PYTHON_BUILD_JOB,
      publishJobs: pypiJobs,
      directoryOption: "--pypi-directory .release/python",
      // Explicit artifact names make a missing distribution fail the download.
      artifacts: pypiJobs.map((name) => {
        const directory = name.slice(PYPI_PUBLISH_JOB_PREFIX.length);
        return { name: `release-python-${directory}`, path: `.release/python/${directory}` };
      }),
    },
  ].filter((ecosystem) => ecosystem.publishJobs.length > 0);
  const validation = `needs['${RELEASE_VALIDATION_JOB}']`;
  const download = (name: string, path: string, condition?: string): JobStep => ({
    name: `Download ${name}`,
    ...(condition ? { if: condition } : {}),
    uses: github.ActionRefs.ACTIONS_DOWNLOAD_ARTIFACT,
    with: { name, path },
  });
  return {
    if: releaseCondition([
      `${validation}.result == 'success'`,
      ecosystems.map(({ flag }) => `${validation}.outputs.${flag} == 'true'`).join(" || "),
      ...ecosystems.flatMap(({ flag, publishJobs }) =>
        publishJobs.map(
          (name) =>
            `${validation}.outputs.${flag} != 'true' || needs['${name}'].result == 'success'`,
        ),
      ),
    ]),
    needs: [RELEASE_VALIDATION_JOB, ...ecosystems.map(({ buildJob }) => buildJob), ...registryJobs],
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.WRITE },
    timeoutMinutes: 15,
    env: { CI: "true" },
    steps: [
      download("release-tools", ".release/tools"),
      ...ecosystems.flatMap(({ flag, artifacts }) =>
        artifacts.map(({ name, path }) =>
          download(name, path, `\${{ ${validation}.outputs.${flag} == 'true' }}`),
        ),
      ),
      bunSetupStep(),
      {
        name: "Attach release assets",
        shell: "bash",
        env: {
          RELEASE_VERSION: `\${{ ${validation}.outputs.release_version }}`,
          RELEASE_TAG: `\${{ ${validation}.outputs.release_tag }}`,
          ...Object.fromEntries(
            ecosystems.map(({ flag, variable }) => [
              variable,
              `\${{ ${validation}.outputs.${flag} }}`,
            ]),
          ),
          FIRST_BUILD: `\${{ ${ecosystems
            .map(
              ({ flag, buildJob }) =>
                `(${validation}.outputs.${flag} != 'true' || needs['${buildJob}'].outputs.build_attempt == '1')`,
            )
            .join(" && ")} }}`,
          GH_TOKEN: "${{ github.token }}",
          GH_REPO: "${{ github.repository }}",
        },
        run: [
          "options=()",
          ...ecosystems.map(
            ({ variable, directoryOption }) =>
              `if [ "$${variable}" = "true" ]; then options+=(${directoryOption}); fi`,
          ),
          'if [ "$FIRST_BUILD" = "true" ]; then options+=(--allow-unserved); fi',
          'bun .release/tools/release-assets.mjs --version "$RELEASE_VERSION" --tag "$RELEASE_TAG" "${options[@]}"',
        ].join("\n"),
      },
    ],
  };
}

/** Deploy docs and attach release assets after every selected publisher succeeds. */
function refreshReleaseOrdering(workflow: GithubWorkflow): void {
  const registryJobs = publicationRegistryJobs(workflow);
  const docs = workflow.getJob(DOCS_JOB) as Job | undefined;
  if (docs) {
    workflow.updateJob(DOCS_JOB, {
      ...docs,
      needs: [DOCS_BUILD_JOB, ...registryJobs],
      if: releaseCondition([
        `needs['${DOCS_BUILD_JOB}'].result == 'success'`,
        ...publisherPrerequisites(registryJobs),
      ]),
    });
  }
  if (releaseAssetWorkflows.has(workflow) && registryJobs.length > 0) {
    workflow.updateJob(RELEASE_ASSETS_JOB, releaseAssetsJob(registryJobs));
  }
}

/** Keep documentation and release assets behind every configured package registry. */
export function refreshReleaseDependencies(project: DBXToolsJavaScriptProject): void {
  const workflow = releaseWorkflows.get(project);
  if (workflow) {
    refreshReleaseOrdering(workflow);
  }
}

function releaseCheckoutSteps(project: DBXToolsJavaScriptProject, name: string): JobStep[] {
  return [
    github.WorkflowSteps.checkout({
      name,
      with: {
        ref: "${{ github.ref_name }}",
        fetchDepth: 0,
      },
    }),
    bunInstallCacheStep(),
    ...project.renderWorkflowSetup({ mutable: false }),
  ];
}

function releaseValidationJob(
  project: DBXToolsJavaScriptProject,
  tagPrefix: string,
  releaseBranch: string,
  options: DBXToolsReleaseOptions,
): Job {
  return {
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.READ },
    timeoutMinutes: 60,
    env: {
      CI: "true",
      ...RELEASE_INSTALL_ENV,
      ...(options.docs ? docsEnvironment(options.docs) : {}),
    },
    outputs: {
      release_tag: { stepId: "release", outputName: "release_tag" },
      expected_sha: { stepId: "release", outputName: "expected_sha" },
      release_version: { stepId: "release", outputName: "release_version" },
      npm: { stepId: "release", outputName: "npm" },
      pypi: { stepId: "release", outputName: "pypi" },
      docs: { stepId: "release", outputName: "docs" },
    },
    steps: [
      ...releaseCheckoutSteps(project, "Checkout release source"),
      {
        name: "Verify release context",
        id: "release",
        shell: "bash",
        env: {
          RELEASE_TAG: "${{ github.ref_name }}",
        },
        // prettier-ignore
        run: dedent(
          // ============================================================================
          /*bash*/`
          case "$RELEASE_TAG" in ${tagPrefix}*) ;; *) exit 1 ;; esac
          RELEASE_VERSION="\${RELEASE_TAG#${tagPrefix}}"
          ${taskCommand("release-version.ts").join(" ")} --version "$RELEASE_VERSION"
          git fetch --force origin "+refs/tags/$RELEASE_TAG:refs/tags/$RELEASE_TAG"
          git fetch --force origin "+refs/heads/${releaseBranch}:refs/remotes/origin/${releaseBranch}"
          test "$(git cat-file -t "$RELEASE_TAG")" = "tag"
          RELEASE_SHA="$(git rev-parse "$RELEASE_TAG^{commit}")"
          test "$(git rev-parse HEAD)" = "$RELEASE_SHA"
          test "$(git rev-parse "origin/${releaseBranch}")" = "$RELEASE_SHA"
          test "$(tr -d '\\r\\n' < VERSION)" = "$RELEASE_VERSION"
          echo "release_tag=$RELEASE_TAG" >> "$GITHUB_OUTPUT"
          echo "expected_sha=$RELEASE_SHA" >> "$GITHUB_OUTPUT"
          echo "release_version=$RELEASE_VERSION" >> "$GITHUB_OUTPUT"
          ${taskCommand("release-options.ts").join(" ")} --tag "$RELEASE_TAG" --output "$GITHUB_OUTPUT"
        `
          // ============================================================================
        ),
      },
      { name: "Verify workspace versions", run: "bun run version:check" },
      ...(options.setupSteps ?? []),
      ...releaseValidationSteps(
        "validation",
        (options.validationTasks ?? []).map((task) => ({
          name: `Validate ${task}`,
          run: `bun run ${task}`,
        })),
      ),
      ...(options.releaseAssets ? releaseAssetToolSteps() : []),
    ],
  };
}

function releaseArtifactBuildJob(
  project: DBXToolsJavaScriptProject,
  flag: "npm" | "pypi" | "docs",
  steps: readonly JobStep[],
  options: {
    readonly env?: Readonly<Record<string, string>>;
    readonly setupSteps?: readonly JobStep[];
  } = {},
): Job {
  return {
    if: releaseCondition([
      `needs['${RELEASE_VALIDATION_JOB}'].result == 'success'`,
      `needs['${RELEASE_VALIDATION_JOB}'].outputs.${flag} == 'true'`,
    ]),
    needs: [RELEASE_VALIDATION_JOB],
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.READ },
    timeoutMinutes: 60,
    env: {
      CI: "true",
      ...RELEASE_INSTALL_ENV,
      ...options.env,
    },
    outputs: {
      release_version: { stepId: "release", outputName: "release_version" },
      build_attempt: { stepId: "release", outputName: "build_attempt" },
    },
    steps: [
      ...releaseCheckoutSteps(project, `Checkout ${flag} release source`),
      ...(options.setupSteps ?? []),
      {
        name: "Expose release context",
        id: "release",
        shell: "bash",
        env: {
          RELEASE_VERSION: `\${{ needs['${RELEASE_VALIDATION_JOB}'].outputs.release_version }}`,
        },
        run: [
          'echo "release_version=$RELEASE_VERSION" >> "$GITHUB_OUTPUT"',
          'echo "build_attempt=$GITHUB_RUN_ATTEMPT" >> "$GITHUB_OUTPUT"',
        ].join("\n"),
      },
      ...steps,
    ],
  };
}

function npmBuildSteps(): JobStep[] {
  return [
    {
      name: "Build npm archives",
      env: { RELEASE_VERSION: "${{ steps.release.outputs.release_version }}" },
      run: [
        "bun run compile",
        `${taskCommand("publish.ts").join(" ")} "$RELEASE_VERSION" --skip-compile --output .release/npm`,
        `bun build ${taskCommand("publish-npm.ts")[1]} --target=bun --outfile=.release/npm/publish-npm.mjs`,
      ].join("\n"),
    },
    {
      name: "Upload npm archives",
      uses: github.ActionRefs.ACTIONS_UPLOAD_ARTIFACT,
      with: { name: "release-npm", path: ".release/npm", "if-no-files-found": "error" },
    },
  ];
}

function nodePublishJob(): Job {
  return {
    if: releaseCondition([`needs['${NPM_BUILD_JOB}'].result == 'success'`]),
    needs: [NPM_BUILD_JOB],
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.READ, idToken: JobPermission.WRITE },
    timeoutMinutes: 30,
    env: { CI: "true" },
    outputs: {
      release_version: { stepId: "release", outputName: "release_version" },
    },
    steps: [
      {
        name: "Download npm archives",
        uses: github.ActionRefs.ACTIONS_DOWNLOAD_ARTIFACT,
        with: { name: "release-npm", path: ".release/npm" },
      },
      ...nodeReleaseSetupSteps(),
      {
        name: "Publish npm workspace",
        env: {
          RELEASE_VERSION: `\${{ needs['${NPM_BUILD_JOB}'].outputs.release_version }}`,
          NODE_AUTH_TOKEN: "${{ secrets.NPM_TOKEN }}",
          NPM_CONFIG_PROVENANCE: "true",
        },
        run: 'bun .release/npm/publish-npm.mjs --directory .release/npm --version "$RELEASE_VERSION"',
      },
      {
        name: "Expose release version",
        id: "release",
        shell: "bash",
        env: {
          RELEASE_VERSION: `\${{ needs['${NPM_BUILD_JOB}'].outputs.release_version }}`,
        },
        run: 'echo "release_version=$RELEASE_VERSION" >> "$GITHUB_OUTPUT"',
      },
    ],
  };
}

function addManualDocsWorkflow(
  project: DBXToolsJavaScriptProject,
  releaseBranch: string,
  docs: ReleaseDocsOptions,
  setupSteps: readonly JobStep[],
): void {
  if (!project.github) return;
  const workflow = new GithubWorkflow(project.github, "docs", {
    fileName: DOCS_WORKFLOW_FILE,
    limitConcurrency: true,
    concurrencyOptions: {
      group: "docs",
      cancelInProgress: false,
    },
  });
  docsWorkflows.set(project, workflow);
  workflow.on({ workflowDispatch: {} });
  workflow.file?.addOverride("permissions.contents", "read");
  workflow.addJob("build-docs", {
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.READ },
    timeoutMinutes: 60,
    env: {
      CI: "true",
      ...RELEASE_INSTALL_ENV,
      ...docsEnvironment(docs),
    },
    steps: [
      github.WorkflowSteps.checkout({
        name: "Checkout documentation source",
        with: { ref: releaseBranch, fetchDepth: 0 },
      }),
      bunInstallCacheStep(),
      ...project.renderWorkflowSetup({ mutable: false }),
      ...setupSteps,
      ...docsBuildSteps(docs),
    ],
  });
  workflow.addJob(DOCS_JOB, docsDeployJob(["build-docs"]));
}

/** Owns the single release workflow and local release preparation tasks. */
export class DBXToolsRelease extends Component {
  constructor(project: DBXToolsJavaScriptProject, options: DBXToolsReleaseOptions = {}) {
    super(project);
    project.addGitIgnore(".release/");
    const installCondition =
      "bun -e \"process.exit(process.env.DBX_TOOLS_RELEASE_INSTALL === 'never' ? 1 : 0)\"";
    project.package.installTask.addCondition(installCondition);
    project.package.installCiTask.addCondition(installCondition);
    const tagPrefix = options.tagPrefix ?? "v";
    const releaseBranch = projectReleaseBranch(project);
    releaseTagPrefixes.set(project, tagPrefix);
    project.addTask("bump", {
      execArgs: taskCommand("bump.ts"),
      receiveArgs: true,
      description: "Increment VERSION and synchronize generated workspace versions",
    });
    project.addTask("version:check", {
      execArgs: taskCommand("version-check.ts"),
      description: "Verify every package and generated barrel matches VERSION",
    });
    project.addTask("release:verify-publications", {
      execArgs: taskCommand("verify-publications.ts"),
      receiveArgs: true,
      description: "Verify exact release artifacts against public registries on demand",
    });
    if (options.releaseAssets) {
      project.addTask("release:assets", {
        execArgs: taskCommand(RELEASE_ASSETS_TASK),
        receiveArgs: true,
        description: "Attach published package files to the GitHub release of a tag",
      });
    }
    if (project.github) {
      project.addTask("release", {
        execArgs: taskCommand(
          "release.ts",
          "--prefix",
          tagPrefix,
          "--branch",
          releaseBranch,
          ...(options.validationTasks ?? []).flatMap((task) => ["--validate", task]),
        ),
        receiveArgs: true,
        description: "Run bump, commit it, and push an annotated release tag",
      });
    }
    if (!project.github) return;

    const workflow = new GithubWorkflow(project.github, "release", {
      fileName: RELEASE_WORKFLOW_FILE,
      limitConcurrency: true,
      concurrencyOptions: {
        group: "release",
        // A newer tag must not stop a run between registry publication and the release job.
        cancelInProgress: false,
      },
    });
    releaseWorkflows.set(project, workflow);
    if (options.releaseAssets) releaseAssetWorkflows.add(workflow);
    workflow.runName = "release ${{ github.ref_name }}";
    workflow.on({
      push: { tags: [`${tagPrefix}*`] },
    });
    workflow.file?.addOverride("permissions.contents", "read");
    workflow.addJob(
      RELEASE_VALIDATION_JOB,
      releaseValidationJob(project, tagPrefix, releaseBranch, options),
    );
    if (options.nodeRelease !== false) {
      workflow.addJob(NPM_BUILD_JOB, releaseArtifactBuildJob(project, "npm", npmBuildSteps()));
      workflow.addJob(NODE_PUBLISH_JOB, nodePublishJob());
    }
    workflow.addJob(
      PYTHON_BUILD_JOB,
      releaseArtifactBuildJob(project, "pypi", [], { setupSteps: options.setupSteps }),
    );
    if (options.docs) {
      workflow.addJob(
        DOCS_BUILD_JOB,
        releaseArtifactBuildJob(project, "docs", docsBuildSteps(options.docs), {
          env: docsEnvironment(options.docs),
          setupSteps: options.setupSteps,
        }),
      );
      workflow.addJob(DOCS_JOB, docsDeployJob([DOCS_BUILD_JOB]));
      if (options.docs.manualDeploy) {
        addManualDocsWorkflow(project, releaseBranch, options.docs, options.setupSteps ?? []);
      }
    }
    refreshReleaseDependencies(project);
  }
}
