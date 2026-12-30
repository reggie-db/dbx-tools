#!/usr/bin/env -S bun
/** Run the configured release transaction. */
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { serializeArgs } from "@dbx-tools/cli-args";
import { projectUtils, type ProjectGhAccount, resolveProjectGhAccount } from "@dbx-tools/core";
import { log, parse, sleep, toError } from "@dbx-tools/shared-core";
import type { Command } from "commander";
import { z } from "zod";
import { parsedTaskOptions, runTaskMain, taskCommand } from "./cli.ts";
import {
  LocalPublishOptionsSchema,
  publishLocalRelease,
  resolveLocalRegistry,
} from "./local-publish.ts";
import { writeReleaseNotes } from "./release-notes.ts";
import { assertReleaseVersion } from "./release-version.ts";
import {
  captureTaskCommand,
  runTaskCommand,
  taskCommandSucceeds,
  tryTaskCommand,
} from "../src/_task-command.ts";
import {
  compiledPublishDirectories,
  compilePublishOutput,
  withPublishBuildLock,
} from "../src/_workspace-compile.ts";
import { COMPILED_DIR } from "../src/publish.ts";
import { RELEASE_INSTALL_ENV, RELEASE_WORKFLOW_FILE } from "../src/release-context.ts";
import {
  RELEASE_INSTALL_MODES,
  RELEASE_PUBLISH_TARGETS,
  ReleaseStepSelectionSchema,
  releasePublishesLocally,
  releaseStepSelection,
  releaseTagAnnotation,
  type ReleaseInstallMode,
  type ReleaseSelectionOptions,
} from "../src/release-options.ts";
import { readWorkspaceVersion } from "../src/workspace-version.ts";

const logger = log.logger("projen:release");
const GITHUB_ACTIONS_START_TIMEOUT_MS = 2 * 60_000;
const GITHUB_ACTIONS_POLL_INTERVAL_MS = 2_000;

const GithubReleaseRunSchema = z
  .object({
    databaseId: z.number().int().positive(),
    headBranch: z.string(),
    headSha: z.string(),
    status: z.string(),
    url: z.string(),
  })
  .passthrough();

/** Inputs required to locate and watch one tag-triggered release workflow. */
export interface WatchReleaseGithubActionsOptions {
  readonly account: ProjectGhAccount;
  readonly head: string;
  readonly root: string;
  readonly tag: string;
  readonly watch?: boolean;
  readonly pollIntervalMs?: number;
  readonly startTimeoutMs?: number;
}

/** GitHub release watcher boundary replaceable by release tests. */
export type ReleaseGithubActionsWatcher = (
  options: WatchReleaseGithubActionsOptions,
) => Promise<void>;

/** Inputs required to find the newest successfully deployed release tag. */
export interface ResolveSuccessfulReleaseTagOptions {
  readonly account: ProjectGhAccount;
  readonly prefix: string;
  readonly root: string;
}

/** Successful release lookup boundary replaceable by release tests. */
export type SuccessfulReleaseTagResolver = (
  options: ResolveSuccessfulReleaseTagOptions,
) => string | undefined;

type ReleaseNotesWriter = (
  options: Parameters<typeof writeReleaseNotes>[0],
) => string | Promise<string>;

function startReleaseNotesProcess(
  options: Pick<
    Parameters<typeof writeReleaseNotes>[0],
    "instructions" | "prefix" | "root" | "successfulTag" | "version"
  >,
): Promise<void> {
  const args = serializeArgs(options);
  const child = Bun.spawn(
    [process.execPath, fileURLToPath(new URL("./release-notes.ts", import.meta.url)), ...args],
    {
      cwd: options.root,
      stdout: "inherit",
      stderr: "inherit",
    },
  );
  return child.exited.then((code) => {
    if (code !== 0) throw new Error(`release-note generation failed with exit code ${code}`);
  });
}

function githubRepository(account: ProjectGhAccount): string {
  return account.host === "github.com"
    ? account.remote.repository
    : `${account.host}/${account.remote.repository}`;
}

/** Find the newest release tag whose GitHub Actions release workflow succeeded. */
export function resolveSuccessfulReleaseTag(
  options: ResolveSuccessfulReleaseTagOptions,
): string | undefined {
  const { account, prefix, root } = options;
  const output = captureTaskCommand(
    root,
    "gh",
    [
      "run",
      "list",
      "--repo",
      githubRepository(account),
      "--workflow",
      RELEASE_WORKFLOW_FILE,
      "--event",
      "push",
      "--status",
      "success",
      "--limit",
      "100",
      "--json",
      "databaseId,headBranch,headSha,status,url",
    ],
    { env: account.env, stderr: "inherit" },
  );
  const parsed = z.array(GithubReleaseRunSchema).safeParse(parse(output, []));
  if (!parsed.success) {
    logger.warn("GitHub returned invalid successful release workflow metadata", {
      error: parsed.error,
      repository: account.remote.repository,
    });
    return undefined;
  }
  for (const run of parsed.data) {
    if (!run.headBranch.startsWith(prefix)) continue;
    const tagHead = gitHead(root, `refs/tags/${run.headBranch}^{}`);
    if (tagHead !== run.headSha) continue;
    if (!taskCommandSucceeds(root, "git", ["merge-base", "--is-ancestor", tagHead, "HEAD"])) {
      continue;
    }
    logger.info("using successful GitHub release as the release-note baseline", {
      repository: account.remote.repository,
      runId: run.databaseId,
      tag: run.headBranch,
      url: run.url,
    });
    return run.headBranch;
  }
  logger.info("no successful GitHub release baseline was found", {
    repository: account.remote.repository,
  });
  return undefined;
}

/** Whether this release selection has remote work worth watching. */
export function shouldWatchReleaseGithubActions(
  options: Pick<ReleaseSelectionOptions, "publish"> & { readonly watchGithubActions?: boolean },
  selection: ReturnType<typeof releaseStepSelection>,
): boolean {
  if (options.watchGithubActions !== true) return false;
  if (options.publish === "local" && !selection.npm && !selection.pypi && !selection.docs) {
    return false;
  }
  return Object.values(selection).some(Boolean);
}

/** Print a tag-triggered workflow URL and optionally wait for it through GitHub CLI. */
export async function watchReleaseGithubActions(
  options: WatchReleaseGithubActionsOptions,
): Promise<void> {
  const {
    account,
    head,
    root,
    tag,
    watch = true,
    pollIntervalMs = GITHUB_ACTIONS_POLL_INTERVAL_MS,
    startTimeoutMs = GITHUB_ACTIONS_START_TIMEOUT_MS,
  } = options;
  const repository = githubRepository(account);
  const deadline = Date.now() + startTimeoutMs;
  let run: z.infer<typeof GithubReleaseRunSchema> | undefined;
  while (!run && Date.now() < deadline) {
    const output = captureTaskCommand(
      root,
      "gh",
      [
        "run",
        "list",
        "--repo",
        repository,
        "--workflow",
        RELEASE_WORKFLOW_FILE,
        "--commit",
        head,
        "--event",
        "push",
        "--limit",
        "20",
        "--json",
        "databaseId,headBranch,headSha,status,url",
      ],
      { check: true, env: account.env, stderr: "inherit" },
    );
    const parsed = z.array(GithubReleaseRunSchema).safeParse(parse(output, []));
    if (!parsed.success) throw new Error("GitHub returned invalid release workflow metadata");
    run = parsed.data.find(
      (candidate) => candidate.headSha === head && candidate.headBranch === tag,
    );
    if (!run) await sleep(pollIntervalMs);
  }
  if (!run) {
    logger.warn("GitHub Actions release run did not start before the watch timeout", {
      repository: account.remote.repository,
      tag,
    });
    return;
  }

  logger.info(watch ? "watching GitHub Actions release" : "GitHub Actions release started", {
    repository: account.remote.repository,
    runId: run.databaseId,
    status: run.status,
    url: run.url,
  });
  if (!watch) return;
  try {
    runTaskCommand(
      root,
      "gh",
      ["run", "watch", String(run.databaseId), "--repo", repository, "--exit-status"],
      { env: { ...account.env, GH_PAGER: "cat" } },
    );
  } catch (error) {
    tryTaskCommand(
      root,
      "gh",
      ["run", "view", String(run.databaseId), "--repo", repository, "--log-failed"],
      { env: { ...account.env, GH_PAGER: "cat" } },
    );
    throw error;
  }
}

function gitHead(root: string, ref: string): string | undefined {
  if (!taskCommandSucceeds(root, "git", ["rev-parse", "--verify", ref])) return undefined;
  return captureTaskCommand(root, "git", ["rev-parse", ref], { check: true });
}

function isAncestor(root: string, ancestor: string, descendant: string): boolean {
  return taskCommandSucceeds(root, "git", ["merge-base", "--is-ancestor", ancestor, descendant]);
}

function assertAncestor(root: string, ancestor: string, descendant: string, message: string): void {
  if (!isAncestor(root, ancestor, descendant)) {
    throw new Error(message);
  }
}

/** Replace the local annotated tag object with the tag object created on the remote. */
export function refreshReleaseTagFromRemote(options: {
  readonly expectedObject: string;
  readonly remote: string;
  readonly root: string;
  readonly tag: string;
}): void {
  const { expectedObject, remote, root, tag } = options;
  const ref = `refs/tags/${tag}`;
  runTaskCommand(root, "git", ["fetch", "--force", remote, `${ref}:${ref}`]);
  const localObject = captureTaskCommand(root, "git", ["rev-parse", ref], { check: true });
  if (localObject !== expectedObject) {
    throw new Error(
      `remote ${tag} resolved to ${localObject || "<empty>"}, expected ${expectedObject}`,
    );
  }
}

function pushAnnotatedReleaseTag(options: {
  readonly annotation: string;
  readonly branch: string;
  readonly head: string;
  readonly remote: string;
  readonly root: string;
  readonly tag: string;
}): void {
  const { annotation, branch, head, remote, root, tag } = options;
  runTaskCommand(root, "git", ["tag", "--annotate", tag, "--message", annotation]);
  const githubAccount = resolveProjectGhAccount(root, { remote });
  if (!githubAccount) {
    logger.warn(
      "no authenticated GitHub account can access the release repository; using git push",
    );
    runTaskCommand(root, "git", ["push", remote, `refs/tags/${tag}`]);
    return;
  }

  const remoteBranch = captureTaskCommand(
    root,
    "git",
    ["ls-remote", remote, `refs/heads/${branch}`],
    { check: true },
  )
    .split(/\s+/)[0]
    ?.trim();
  if (remoteBranch !== head) {
    throw new Error(
      `cannot tag ${githubAccount.remote.repository}: ${remote}/${branch} does not equal local HEAD`,
    );
  }
  let remoteRefCreated = false;
  try {
    const tagObject = captureTaskCommand(
      root,
      "gh",
      [
        "api",
        "--hostname",
        githubAccount.host,
        "--method",
        "POST",
        `repos/${githubAccount.remote.repository}/git/tags`,
        "-f",
        `tag=${tag}`,
        "-f",
        `message=${annotation}`,
        "-f",
        `object=${head}`,
        "-f",
        "type=commit",
        "--jq",
        ".sha",
      ],
      { check: true, env: githubAccount.env, stderr: "inherit" },
    );
    if (!tagObject) throw new Error(`GitHub did not return an annotated tag object for ${tag}`);
    runTaskCommand(
      root,
      "gh",
      [
        "api",
        "--hostname",
        githubAccount.host,
        "--method",
        "POST",
        `repos/${githubAccount.remote.repository}/git/refs`,
        "-f",
        `ref=refs/tags/${tag}`,
        "-f",
        `sha=${tagObject}`,
        "--silent",
      ],
      { env: githubAccount.env },
    );
    remoteRefCreated = true;
    refreshReleaseTagFromRemote({ expectedObject: tagObject, remote, root, tag });
    logger.info(`created ${tag} through the GitHub API`, {
      account: githubAccount.login,
      host: githubAccount.host,
      repository: githubAccount.remote.repository,
      sha: head,
    });
  } catch (error) {
    if (remoteRefCreated) throw error;
    logger.warn("GitHub API tag creation failed; using git push", {
      error: toError(error),
      repository: githubAccount.remote.repository,
    });
    runTaskCommand(root, "git", ["push", remote, `refs/tags/${tag}`]);
  }
}

export async function prepareReleaseBranch(options: {
  readonly branch: string;
  readonly beforePush?: () => void | Promise<void>;
  readonly remote: string;
  readonly root: string;
}): Promise<void> {
  const { beforePush, branch, remote, root } = options;
  const sourceBranch = captureTaskCommand(root, "git", ["branch", "--show-current"], {
    check: true,
  });
  if (!sourceBranch) throw new Error("release cannot run from a detached HEAD");

  const initialStatus = captureTaskCommand(
    root,
    "git",
    ["status", "--porcelain=v1", "--untracked-files=all"],
    { check: true },
  );
  runTaskCommand(root, "git", ["fetch", "--prune", remote, "--tags"]);
  let sourceHead = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
  const remoteSourceHead = gitHead(root, `refs/remotes/${remote}/${sourceBranch}`);
  if (remoteSourceHead && !isAncestor(root, remoteSourceHead, sourceHead)) {
    if (!initialStatus && isAncestor(root, sourceHead, remoteSourceHead)) {
      logger.info("source branch is behind its remote; fast-forwarding it", {
        sourceBranch,
      });
      runTaskCommand(root, "git", ["merge", "--ff-only", `${remote}/${sourceBranch}`]);
      sourceHead = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
    } else {
      throw new Error(`cannot fast-forward ${remote}/${sourceBranch} to ${sourceBranch}`);
    }
  }

  const status = captureTaskCommand(
    root,
    "git",
    ["status", "--porcelain=v1", "--untracked-files=all"],
    { check: true },
  );
  if (status) {
    runTaskCommand(root, "git", ["add", "--all"]);
    runTaskCommand(root, "git", ["commit", "-m", "chore: prepare release"]);
  }
  sourceHead = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });

  let candidateHead = sourceHead;
  let detachedCandidate = false;
  if (sourceBranch !== branch) {
    const remoteMain = gitHead(root, `refs/remotes/${remote}/${branch}`);
    if (!remoteMain) throw new Error(`release branch ${remote}/${branch} does not exist`);
    if (!isAncestor(root, remoteMain, sourceHead) && isAncestor(root, sourceHead, remoteMain)) {
      logger.info("source branch is already contained in the release branch; fast-forwarding it", {
        branch,
        sourceBranch,
      });
      runTaskCommand(root, "git", ["merge", "--ff-only", `${remote}/${branch}`]);
      candidateHead = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
    } else if (!isAncestor(root, remoteMain, sourceHead)) {
      logger.info("source and release branches diverged; preparing a merge candidate", {
        branch,
        sourceBranch,
      });
      runTaskCommand(root, "git", ["switch", "--detach", remoteMain]);
      try {
        runTaskCommand(root, "git", [
          "merge",
          "--no-ff",
          "--no-edit",
          "-m",
          `Merge ${sourceBranch} into ${branch}`,
          sourceHead,
        ]);
      } catch (error) {
        if (taskCommandSucceeds(root, "git", ["rev-parse", "--verify", "MERGE_HEAD"])) {
          tryTaskCommand(root, "git", ["merge", "--abort"]);
        }
        runTaskCommand(root, "git", ["switch", sourceBranch]);
        throw new Error(`cannot merge ${sourceBranch} into ${branch} without conflicts`, {
          cause: error,
        });
      }
      candidateHead = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
      detachedCandidate = true;
    }
  }

  try {
    await beforePush?.();
    const validationStatus = captureTaskCommand(
      root,
      "git",
      ["status", "--porcelain=v1", "--untracked-files=all"],
      { check: true },
    );
    if (validationStatus) {
      throw new Error("release validation modified the working tree");
    }
  } catch (error) {
    if (detachedCandidate) runTaskCommand(root, "git", ["switch", sourceBranch]);
    throw error;
  }

  if (detachedCandidate) {
    runTaskCommand(root, "git", ["branch", "--force", sourceBranch, candidateHead]);
    runTaskCommand(root, "git", ["switch", sourceBranch]);
  }

  if (sourceBranch === branch) {
    runTaskCommand(root, "git", ["push", "--atomic", remote, `HEAD:${branch}`]);
    return;
  }

  const localMain = gitHead(root, `refs/heads/${branch}`);
  if (localMain) {
    assertAncestor(
      root,
      localMain,
      candidateHead,
      `cannot safely fast-forward local ${branch} to ${sourceBranch}`,
    );
  } else {
    runTaskCommand(root, "git", ["branch", branch, `${remote}/${branch}`]);
  }
  const releaseWorktree = synchronizeBranchWorktree(root, branch, candidateHead);
  if (releaseWorktree) {
    logger.info("synchronized release branch in its existing worktree", {
      branch,
      releaseWorktree,
      sourceBranch,
    });
  } else {
    runTaskCommand(root, "git", ["switch", branch]);
    runTaskCommand(root, "git", ["merge", "--ff-only", sourceBranch]);
  }
  runTaskCommand(root, "git", [
    "push",
    "--atomic",
    remote,
    `${candidateHead}:refs/heads/${sourceBranch}`,
    `${candidateHead}:refs/heads/${branch}`,
  ]);
}

/** Path of the worktree that has `branch` checked out, excluding `root`. */
function branchWorktreeElsewhere(root: string, branch: string): string | undefined {
  const current = captureTaskCommand(root, "git", ["rev-parse", "--show-toplevel"], {
    check: true,
  });
  const listing = captureTaskCommand(root, "git", ["worktree", "list", "--porcelain"], {
    check: true,
  });
  let worktree: string | undefined;
  for (const line of listing.split("\n")) {
    if (line.startsWith("worktree ")) worktree = line.slice("worktree ".length);
    if (
      line === `branch refs/heads/${branch}` &&
      worktree &&
      realpathSync(worktree) !== realpathSync(current)
    ) {
      return worktree;
    }
  }
  return undefined;
}

/** Fast-forward a branch checked out in another clean worktree to `targetHead`. */
function synchronizeBranchWorktree(
  root: string,
  branch: string,
  targetHead: string,
): string | undefined {
  const worktree = branchWorktreeElsewhere(root, branch);
  if (!worktree) return undefined;
  const status = captureTaskCommand(
    worktree,
    "git",
    ["status", "--porcelain=v1", "--untracked-files=all"],
    { check: true },
  );
  if (status) {
    throw new Error(
      `cannot synchronize local ${branch} worktree at ${worktree}; working tree is not clean`,
    );
  }
  const currentHead = captureTaskCommand(worktree, "git", ["rev-parse", "HEAD"], { check: true });
  assertAncestor(
    worktree,
    currentHead,
    targetHead,
    `cannot safely fast-forward local ${branch} worktree to release HEAD`,
  );
  runTaskCommand(worktree, "git", ["merge", "--ff-only", targetHead]);
  const synchronizedHead = captureTaskCommand(worktree, "git", ["rev-parse", "HEAD"], {
    check: true,
  });
  if (synchronizedHead !== targetHead) {
    throw new Error(
      `local ${branch} worktree resolved to ${synchronizedHead}, expected ${targetHead}`,
    );
  }
  return worktree;
}

export async function runRelease(
  options: ReleaseSelectionOptions & {
    readonly root: string;
    readonly branch: string;
    readonly bump?: boolean;
    readonly prefix: string;
    readonly remote: string;
    readonly localPublish?: boolean;
    readonly localRegistry?: string;
    readonly localPypi?: string;
    readonly install?: ReleaseInstallMode;
    readonly pythonRoot?: string;
    readonly validation?: boolean;
    readonly validationTasks?: readonly string[];
    /** After tagging, stage and deploy the AppKit demo app. Off by default. */
    readonly demoDeploy?: boolean;
    /** Optional Databricks CLI profile passed to the local demo deployment. */
    readonly demoProfile?: string;
    /** Write `docs/releases/vX.Y.Z.md` via Genie, with a git-log fallback. On by default. */
    readonly releaseNotes?: boolean;
    /** Additional instructions appended to the standard Genie release-notes prompt. */
    readonly releaseNotesInstructions?: string;
    /** Complete release notes supplied directly instead of invoking Genie. */
    readonly releaseNotesText?: string;
    /** Path to complete release notes supplied instead of invoking Genie. */
    readonly releaseNotesFile?: string;
    readonly writeReleaseNotes?: ReleaseNotesWriter;
    /** After local release actions, wait for and stream the matching GitHub Actions run. */
    readonly watchGithubActions?: boolean;
    readonly githubActionsWatcher?: ReleaseGithubActionsWatcher;
    readonly resolveGithubAccount?: typeof resolveProjectGhAccount;
    readonly resolveSuccessfulReleaseTag?: SuccessfulReleaseTagResolver;
  },
): Promise<string> {
  const { branch, prefix, remote, root } = options;
  const selection = releaseStepSelection(options);
  const localValidation = options.validation ?? true;
  const install = options.install ?? "auto";
  let githubAccount: ProjectGhAccount | undefined;
  let githubAccountResolved = false;
  const getGithubAccount = (): ProjectGhAccount | undefined => {
    if (!githubAccountResolved) {
      githubAccount = (options.resolveGithubAccount ?? resolveProjectGhAccount)(root, { remote });
      githubAccountResolved = true;
    }
    return githubAccount;
  };

  if (options.releaseNotesText !== undefined && options.releaseNotesFile !== undefined) {
    throw new Error("--release-notes-text and --release-notes-file are mutually exclusive");
  }
  if (
    options.releaseNotesInstructions !== undefined &&
    (options.releaseNotesText !== undefined || options.releaseNotesFile !== undefined)
  ) {
    throw new Error("--release-notes-instructions cannot be combined with supplied release notes");
  }
  if (
    options.releaseNotes === false &&
    (options.releaseNotesText !== undefined || options.releaseNotesFile !== undefined)
  ) {
    throw new Error("--no-release-notes cannot be combined with supplied release notes");
  }

  if (install === "always") {
    runTaskCommand(root, "bun", ["install"], {
      env: { ...process.env, ...RELEASE_INSTALL_ENV },
    });
  }
  const localPublish = (options.localPublish ?? true) && releasePublishesLocally(options.publish);
  const localRegistry = options.npm === false ? "false" : (options.localRegistry ?? "auto");
  // Local npm publication needs a clean compile. When validation compiles anyway, make
  // that compile the clean one so publication only has to confirm it is current.
  const cleanValidationCompile =
    localValidation &&
    localPublish &&
    (options.validationTasks ?? []).includes("compile") &&
    resolveLocalRegistry(localRegistry) !== undefined;
  let reuseCompile = false;
  await prepareReleaseBranch({
    branch,
    remote,
    root,
    beforePush: async () => {
      for (const task of localValidation ? (options.validationTasks ?? []) : []) {
        if (task === "compile" && cleanValidationCompile) {
          await withPublishBuildLock(root, () =>
            compilePublishOutput({
              root,
              directories: compiledPublishDirectories(root, COMPILED_DIR),
              outDir: COMPILED_DIR,
              clean: true,
              fallback: false,
              log: (message) => logger.info(message),
            }),
          );
          reuseCompile = true;
        }
        runTaskCommand(root, "bun", ["run", task]);
      }
    },
  });

  runTaskCommand(root, "git", ["fetch", remote, branch, "--tags"]);
  if (options.bump ?? true) {
    runTaskCommand(root, "bun", ["run", "bump"], {
      env: {
        ...process.env,
        ...RELEASE_INSTALL_ENV,
        DBX_TOOLS_RELEASE_INSTALL: install === "auto" ? "auto" : "never",
      },
    });
  }

  const version = readWorkspaceVersion(root);
  const tag = `${prefix}${version}`;
  assertReleaseVersion(version, { root, prefixes: [prefix], assertNext: true });

  if (taskCommandSucceeds(root, "git", ["rev-parse", "--verify", `refs/tags/${tag}`])) {
    throw new Error(`release tag ${tag} already exists`);
  }

  runTaskCommand(root, "bun", ["run", "version:check"]);
  const shouldWriteReleaseNotes = (options.releaseNotes ?? true) && (options.bump ?? true);
  const suppliedReleaseNotes =
    options.releaseNotesText !== undefined || options.releaseNotesFile !== undefined;
  let releaseNotesOptions: Parameters<typeof writeReleaseNotes>[0] | undefined;
  let releaseNotesGeneration: Promise<unknown> | undefined;
  if (shouldWriteReleaseNotes) {
    let successfulTag: string | undefined;
    if (!suppliedReleaseNotes) {
      const account = getGithubAccount();
      if (account) {
        successfulTag = (options.resolveSuccessfulReleaseTag ?? resolveSuccessfulReleaseTag)({
          account,
          prefix,
          root,
        });
      } else {
        logger.info("successful GitHub release baseline is unavailable: no authenticated account", {
          remote,
        });
      }
    }
    releaseNotesOptions = {
      prefix,
      root,
      successfulTag,
      version,
      content: options.releaseNotesText,
      file: options.releaseNotesFile,
      instructions: options.releaseNotesInstructions,
    };
    if (!suppliedReleaseNotes) {
      releaseNotesGeneration = options.writeReleaseNotes
        ? Promise.resolve(options.writeReleaseNotes(releaseNotesOptions))
        : startReleaseNotesProcess(releaseNotesOptions);
    }
  }
  if (releaseNotesOptions) {
    if (suppliedReleaseNotes) {
      await (options.writeReleaseNotes ?? writeReleaseNotes)(releaseNotesOptions);
    } else {
      await releaseNotesGeneration;
    }
  }
  const status = captureTaskCommand(
    root,
    "git",
    ["status", "--porcelain=v1", "--untracked-files=all"],
    { check: true },
  );
  if (status) {
    if (!(options.bump ?? true)) {
      throw new Error("--no-bump requires an already committed synchronized version");
    }
    if (taskCommandSucceeds(root, "git", ["diff", "--quiet", "HEAD", "--", "VERSION"])) {
      throw new Error("release changes must include the local VERSION bump");
    }
    runTaskCommand(root, "git", ["add", "--all"]);
    runTaskCommand(root, "git", ["commit", "-m", `chore(release): ${version}`]);
  }

  const remoteHead = captureTaskCommand(root, "git", ["rev-parse", `${remote}/${branch}`], {
    check: true,
  });
  const head = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
  if (!taskCommandSucceeds(root, "git", ["merge-base", "--is-ancestor", remoteHead, head])) {
    throw new Error(
      `cannot fast-forward ${remote}/${branch} to HEAD; ${branch} has diverged (rebase before release)`,
    );
  }

  const releaseWorktree = synchronizeBranchWorktree(root, branch, head);
  if (releaseWorktree) {
    logger.info("synchronized final release commit in the existing release worktree", {
      branch,
      releaseWorktree,
    });
  }
  runTaskCommand(root, "git", ["push", remote, `HEAD:${branch}`]);
  try {
    pushAnnotatedReleaseTag({
      annotation: releaseTagAnnotation(tag, selection),
      branch,
      head,
      remote,
      root,
      tag,
    });
  } catch (error) {
    if (taskCommandSucceeds(root, "git", ["rev-parse", "--verify", `refs/tags/${tag}`])) {
      runTaskCommand(root, "git", ["tag", "--delete", tag]);
    }
    throw error;
  }
  logger.success(`released ${tag}`, { sha: head });

  // Restore local deploys: when a non-standard (loopback) npm or uv registry is
  // configured, publish the freshly tagged version to it directly. Detection and
  // publishing are owned by local-publish.ts; this no-ops on standard registries.
  if (localPublish) {
    await publishLocalRelease({
      head,
      localPypi: options.pypi === false ? "false" : (options.localPypi ?? "auto"),
      localRegistry,
      pythonRoot: options.pythonRoot ?? "packages/py",
      reuseCompile,
      root,
      version,
    });
  }

  if (options.demoDeploy) {
    // The release already validated this commit locally or delegated it to CI, so the
    // deployment only rebuilds its post-compile artifacts.
    const demoArgs = serializeArgs({
      validation: false,
      ...(options.demoProfile ? { profile: options.demoProfile } : {}),
    });
    runTaskCommand(root, "bun", [
      "run",
      "demo:deploy",
      ...(demoArgs.length > 0 ? ["--", ...demoArgs] : []),
    ]);
  }

  const hasRemoteReleaseWork =
    Object.values(selection).some(Boolean) &&
    !(options.publish === "local" && !selection.npm && !selection.pypi && !selection.docs);
  if (hasRemoteReleaseWork) {
    const account = getGithubAccount();
    if (account) {
      await (options.githubActionsWatcher ?? watchReleaseGithubActions)({
        account,
        head,
        root,
        tag,
        watch: shouldWatchReleaseGithubActions(options, selection),
      });
    } else {
      logger.info("GitHub Actions release URL is unavailable: no authenticated account", {
        remote,
        tag,
      });
    }
  }

  return tag;
}

const localPublishFields = LocalPublishOptionsSchema.shape;
const releaseStepFields = ReleaseStepSelectionSchema.unwrap().shape;

export const ReleaseOptionsSchema = z.object({
  root: localPublishFields.root,
  branch: z.string().trim().min(1).default("main").describe("Release branch"),
  prefix: localPublishFields.prefix,
  remote: z.string().trim().min(1).default("origin").describe("Git remote"),
  pythonRoot: localPublishFields.pythonRoot,
  validate: z
    .array(z.string().trim().min(1))
    .default([])
    .describe("Repeatable task to run on the merged candidate before remote release side effects"),
  bump: z
    .boolean()
    .default(true)
    .describe("Create and synchronize a patch bump; disable only for an existing committed bump"),
  publish: z.enum(RELEASE_PUBLISH_TARGETS).default("auto").describe("Publication scope"),
  install: z
    .enum(RELEASE_INSTALL_MODES)
    .default("auto")
    .describe("Dependency install mode: auto follows manifests, always installs, never reuses"),
  npm: releaseStepFields.npm.default(true).describe("Build and publish npm packages"),
  pypi: releaseStepFields.pypi.default(true).describe("Build and publish Python packages"),
  docs: releaseStepFields.docs.optional().describe("Build and deploy documentation"),
  validation: releaseStepFields.validation
    .default(true)
    .describe("Run release validation tasks locally before remote release side effects"),
  ciValidation: releaseStepFields.validation
    .default(false)
    .describe("Repeat release validation tasks in the tag-triggered GitHub Actions workflow"),
  watchGithubActions: z
    .boolean()
    .default(false)
    .describe("Wait for the tag-triggered GitHub Actions release to complete"),
  releaseNotes: z
    .boolean()
    .default(true)
    .describe("Generate and commit release notes for a new version bump"),
  releaseNotesText: z
    .string()
    .optional()
    .describe("Write supplied release-note Markdown without invoking Genie"),
  releaseNotesFile: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Copy release-note Markdown from this file without invoking Genie"),
  releaseNotesInstructions: z
    .string()
    .optional()
    .describe("Append instructions to the Genie release-note prompt"),
  demoDeploy: z
    .boolean()
    .optional()
    .describe("Run the local-only AppKit demo deployment after tagging and publication"),
  profile: z
    .string()
    .trim()
    .min(1)
    .optional()
    .describe("Optional Databricks CLI profile passed to the demo deployment"),
  localPublish: z.boolean().default(true).describe("Publish to configured local registries"),
  localRegistry: localPublishFields.localRegistry,
  localPypi: localPublishFields.localPypi,
});

/** Build the release task's schema-driven parser without executing release operations. */
export function createReleaseCommand(): Command {
  return taskCommand(
    import.meta.url,
    "Prepare an annotated release and select its build and publication steps",
    ReleaseOptionsSchema,
  ).action(async (_options: unknown, command: Command) => {
    const options = parsedTaskOptions(command, ReleaseOptionsSchema);
    await runRelease({
      root: options.root ?? projectUtils.root() ?? process.cwd(),
      branch: options.branch,
      bump: options.bump,
      prefix: options.prefix,
      remote: options.remote,
      pythonRoot: options.pythonRoot,
      localPublish: options.localPublish,
      localRegistry: options.localRegistry,
      localPypi: options.localPypi,
      install: options.install,
      publish: options.publish,
      npm: options.npm,
      pypi: options.pypi,
      docs: options.docs,
      validation: options.validation,
      ciValidation: options.ciValidation,
      watchGithubActions: options.watchGithubActions,
      validationTasks: options.validate,
      demoDeploy: options.demoDeploy,
      demoProfile: options.profile,
      releaseNotes: options.releaseNotes,
      releaseNotesInstructions: options.releaseNotesInstructions,
      releaseNotesText: options.releaseNotesText,
      releaseNotesFile: options.releaseNotesFile,
    });
  });
}

/** Execute the native release task parser. */
export async function main(): Promise<void> {
  await createReleaseCommand().parseAsync();
}

await runTaskMain(import.meta, main);
