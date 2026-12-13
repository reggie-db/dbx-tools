/**
 * Unified annotated-tag release workflow generation.
 *
 * Projen's native `Release` owns a different lifecycle: it calculates versions
 * from commits, generates changelogs and GitHub Releases, and publishes Publib's
 * ecosystem-specific artifact tree from branch workflows. This repository
 * instead creates one reviewed `VERSION` commit and annotated `v*` tag locally,
 * requires that tag to equal `origin/main`, omits GitHub Releases, and builds
 * npm, Python, and documentation artifacts once before isolated publication
 * jobs download them. `DBXToolsRelease` therefore remains separate while native
 * workflow and project primitives own the YAML model and setup steps.
 */
import { dedent } from "@dbx-tools/shared-core";
import { Component, github } from "projen";
import { GithubWorkflow } from "projen/lib/github";
import { JobPermission, type Job, type JobStep } from "projen/lib/github/workflows-model";
import { BUN_VERSION } from "./bun-workflow.ts";
import { projectReleaseBranch, taskCommand, type DBXToolsJavaScriptProject } from "./project-js.ts";
import {
  PUBLIC_NPM_REGISTRY_URL,
  PUBLICATION_WAIT_TIMEOUT_SECONDS,
  RELEASE_INSTALL_ENV,
  RELEASE_WORKFLOW_FILE,
} from "./release-context.ts";
import type { ReleaseStepSelection } from "./release-options.ts";

/** Node.js version used by release build and documentation jobs. */
export const NODE_VERSION = "24";
/** Exact uv version installed in Python workflow jobs. */
export const UV_VERSION = "0.11.28";
const NPM_VERSION = "11.4.2";
const PUBLICATION_VERIFIER_JOB = "verify-publications";
/** Job that verifies the tagged source and runs optional release validation. */
export const RELEASE_VALIDATION_JOB = "validate-release";
/** Job that builds the npm publication artifacts. */
export const NPM_BUILD_JOB = "build-npm";
/** Job that builds the Python publication artifacts. */
export const PYTHON_BUILD_JOB = "build-python";
/** Job that builds the documentation artifact. */
export const DOCS_BUILD_JOB = "build-docs";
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
  /** Build and deploy generated documentation through GitHub Pages. */
  readonly docs?: ReleaseDocsOptions;
  /** Python package root used by attached Python publication jobs. */
  readonly pythonRoot?: string;
  /** Repository task names run after VERSION verification and before publication. */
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

/** Artifact-only publication runtime and npm authentication; no workspace installation. */
export function nodeReleaseSetupSteps(): readonly JobStep[] {
  return [
    {
      name: "Setup Bun",
      uses: github.ActionRefs.OVEN_SH_SETUP_BUN,
      with: { "bun-version": BUN_VERSION },
    },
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
    (name) => name === "publish-node" || name.startsWith("publish-pypi-"),
  );
}

function publisherPrerequisites(registryJobs: readonly string[]): string[] {
  return registryJobs.map(
    (name) => `(needs['${name}'].result == 'success' || needs['${name}'].result == 'skipped')`,
  );
}

/**
 * Deploy docs after selected publishers succeed, then run the availability
 * verifier. Docs never consume registry availability, so the slow public
 * availability poll must not delay their deployment.
 */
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
  const verifier = workflow.getJob(PUBLICATION_VERIFIER_JOB) as Job | undefined;
  if (verifier) {
    workflow.updateJob(PUBLICATION_VERIFIER_JOB, {
      ...verifier,
      needs: [...registryJobs],
    });
  }
}

/** Keep documentation publication behind every configured package registry. */
export function refreshReleaseDocsDependencies(project: DBXToolsJavaScriptProject): void {
  const workflow = releaseWorkflows.get(project);
  if (workflow) {
    refreshReleaseOrdering(workflow);
  }
}

/** Keep one public availability barrier behind every configured registry publisher. */
export function refreshPublicationVerification(project: DBXToolsJavaScriptProject): void {
  const workflow = releaseWorkflows.get(project);
  if (!workflow) return;
  const registryJobs = publicationRegistryJobs(workflow);
  if (registryJobs.length === 0) return;
  const hasNpm = registryJobs.includes("publish-node");
  const pypiJobs = registryJobs.filter((name) => name.startsWith("publish-pypi-"));
  const hasPypi = pypiJobs.length > 0;
  const selected = registryJobs.map((name) => `needs['${name}'].result == 'success'`).join(" || ");
  const prerequisites = publisherPrerequisites(registryJobs);
  const releaseVersion = `\${{ ${registryJobs
    .map((name) => `needs['${name}'].outputs.release_version`)
    .join(" || ")} }}`;
  const pypiSucceeded = pypiJobs.map((name) => `needs['${name}'].result == 'success'`).join(" || ");
  const job: Job = {
    if: releaseCondition([`(${selected})`, ...prerequisites]),
    needs: [...registryJobs],
    runsOn: ["ubuntu-latest"],
    permissions: { contents: JobPermission.READ },
    timeoutMinutes: Math.ceil(PUBLICATION_WAIT_TIMEOUT_SECONDS / 60) + 5,
    steps: [
      {
        ...github.WorkflowSteps.checkout({
          name: "Checkout release source",
          with: { ref: "${{ github.ref_name }}", fetchDepth: 1 },
        }),
      },
      bunInstallCacheStep(),
      {
        name: "Setup Bun",
        uses: github.ActionRefs.OVEN_SH_SETUP_BUN,
        with: { "bun-version": BUN_VERSION },
      },
      { name: "Install dependencies", run: "bun install --frozen-lockfile" },
      ...(hasNpm
        ? [
            {
              name: "Download npm archives",
              if: "${{ needs['publish-node'].result == 'success' }}",
              uses: github.ActionRefs.ACTIONS_DOWNLOAD_ARTIFACT,
              with: { name: "release-npm", path: ".release/npm" },
            },
          ]
        : []),
      ...(hasPypi
        ? [
            {
              name: "Download Python distributions",
              if: `\${{ ${pypiSucceeded} }}`,
              uses: github.ActionRefs.ACTIONS_DOWNLOAD_ARTIFACT,
              with: {
                pattern: "release-python-*",
                path: ".release/python",
                "merge-multiple": true,
              },
            },
          ]
        : []),
      {
        name: "Wait for public package availability",
        shell: "bash",
        env: {
          RELEASE_VERSION: releaseVersion,
          VERIFY_NPM: hasNpm ? "${{ needs['publish-node'].result == 'success' }}" : "false",
          VERIFY_PYPI: hasPypi ? `\${{ ${pypiSucceeded} }}` : "false",
        },
        // prettier-ignore
        run: dedent(
          // ============================================================================
          /*bash*/`
            args=(--version "$RELEASE_VERSION")
            if [[ "$VERIFY_NPM" == "true" ]]; then
              args+=(--npm-directory .release/npm)
            fi
            if [[ "$VERIFY_PYPI" == "true" ]]; then
              args+=(--pypi-directory .release/python)
            fi
            bun projen/tasks/verify-publications.ts "\${args[@]}"
          `
          // ============================================================================
        ),
      },
    ],
  };
  if (workflow.getJob(PUBLICATION_VERIFIER_JOB)) {
    workflow.updateJob(PUBLICATION_VERIFIER_JOB, job);
  } else {
    workflow.addJob(PUBLICATION_VERIFIER_JOB, job);
  }
  refreshReleaseOrdering(workflow);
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
          bun node_modules/@dbx-tools/projen/tasks/release-version.ts --version "$RELEASE_VERSION"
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
          bun node_modules/@dbx-tools/projen/tasks/release-options.ts --tag "$RELEASE_TAG" --output "$GITHUB_OUTPUT"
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
        run: 'echo "release_version=$RELEASE_VERSION" >> "$GITHUB_OUTPUT"',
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
        'bun node_modules/@dbx-tools/projen/tasks/publish.ts "$RELEASE_VERSION" --skip-compile --output .release/npm',
        "bun build node_modules/@dbx-tools/projen/tasks/publish-npm.ts --target=bun --outfile=.release/npm/publish-npm.mjs",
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

function addDocsJobs(workflow: GithubWorkflow): void {
  workflow.addJob(DOCS_JOB, docsDeployJob([DOCS_BUILD_JOB]));
  refreshReleaseOrdering(workflow);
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
    if (project.github) {
      project.addTask("release", {
        execArgs: taskCommand(
          "release.ts",
          "--prefix",
          tagPrefix,
          "--branch",
          releaseBranch,
          ...(options.pythonRoot ? ["--python-root", options.pythonRoot] : []),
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
        cancelInProgress: true,
      },
    });
    releaseWorkflows.set(project, workflow);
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
      workflow.addJob("publish-node", nodePublishJob());
    }
    workflow.addJob(
      PYTHON_BUILD_JOB,
      releaseArtifactBuildJob(project, "pypi", [], { setupSteps: options.setupSteps }),
    );
    refreshPublicationVerification(project);
    if (options.docs) {
      workflow.addJob(
        DOCS_BUILD_JOB,
        releaseArtifactBuildJob(project, "docs", docsBuildSteps(options.docs), {
          env: docsEnvironment(options.docs),
          setupSteps: options.setupSteps,
        }),
      );
      addDocsJobs(workflow);
      if (options.docs.manualDeploy) {
        addManualDocsWorkflow(project, releaseBranch, options.docs, options.setupSteps ?? []);
      }
    }
    refreshReleaseDocsDependencies(project);
  }
}
