/** Build and publish the current workspace to configured loopback registries. */
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { npmRegistry } from "@dbx-tools/core";
import { log, isLoopbackHost } from "@dbx-tools/shared-core";
import { z } from "zod";
import { runTaskMain, taskRoot } from "./cli.ts";
import { activePythonIndexes, resolveLocalPypi } from "./python-registry.ts";
import { removeTemporaryTree } from "../src/_packaging-output.ts";
import { devpiUpload } from "../src/_python-upload.ts";
import { captureTaskCommand, runTaskGroup, spawnTaskCommand } from "../src/_task-command.ts";
import { readWorkspaceVersion } from "../src/workspace-version.ts";

const logger = log.logger("projen:local-publish");

/** Registry and source selection shared by a release and a local publication retry. */
export const LocalPublishOptionsSchema = z
  .object({
    root: z.string().trim().min(1).optional().describe("Repository or workspace root"),
    prefix: z.string().default("v").describe("Release tag prefix"),
    pythonRoot: z
      .string()
      .trim()
      .min(1)
      .default("packages/py")
      .describe("Python package root for local publish"),
    localRegistry: z
      .string()
      .trim()
      .min(1)
      .default("auto")
      .describe("Local npm registry selection: auto, false, or URL"),
    localPypi: z
      .string()
      .trim()
      .min(1)
      .default("auto")
      .describe("Local devpi registry selection: auto, false, or URL"),
  })
  .describe("Rebuild and publish an already tagged release to local registries");

/** Options for publishing the tagged workspace to local registries. */
export interface LocalPublishOptions extends Required<
  Omit<z.output<typeof LocalPublishOptionsSchema>, "prefix">
> {
  readonly head: string;
  readonly version: string;
  /** Keep the clean compile the release validated instead of compiling from scratch again. */
  readonly reuseCompile?: boolean;
}

export function resolveLocalRegistry(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed || trimmed.toLowerCase() === "false") return undefined;
  if (trimmed.toLowerCase() === "auto") {
    const registry = npmRegistry();
    return registry && isLoopbackHost(registry) ? registry.href : undefined;
  }
  return trimmed;
}

/** Outcome of a local publish: which ecosystems were deployed to a local registry. */
export interface LocalPublishResult {
  readonly npm: boolean;
  readonly python: boolean;
}

/** Resolve a sibling release task after task implementations are flattened. */
export function localPublishTaskPath(
  task: "publish.ts" | "publish-python.ts" | "publish-npm.ts",
): string {
  return fileURLToPath(new URL(task, import.meta.url));
}

function verifySource({ root, version, head }: LocalPublishOptions): void {
  if (
    readWorkspaceVersion(root) !== version ||
    captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true }) !== head ||
    captureTaskCommand(root, "git", ["status", "--porcelain=v1", "--untracked-files=all"], {
      check: true,
    })
  ) {
    throw new Error(`Local publication requires a clean checkout of ${version} at ${head}`);
  }
}

/** Pin the complete private output of each successful builder until its sibling finishes. */
function artifactDigest(directory: string): string {
  const hash = createHash("sha256");
  const entries = readdirSync(directory, { withFileTypes: true });
  if (!entries.length) throw new Error(`Empty local release output: ${directory}`);
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (!entry.isFile()) throw new Error(`Unexpected local release output: ${entry.name}`);
    const bytes = readFileSync(join(directory, entry.name));
    hash.update(`${entry.name}\0${bytes.length}\0`).update(bytes);
  }
  return hash.digest("hex");
}

/** Build and check every selected ecosystem before starting any upload. */
export async function publishLocalRelease(
  options: LocalPublishOptions,
  spawn: typeof spawnTaskCommand = spawnTaskCommand,
  verify: typeof verifySource = verifySource,
): Promise<LocalPublishResult> {
  const root = resolve(options.root);
  const localRegistry = resolveLocalRegistry(options.localRegistry);
  const autoPython = options.localPypi.toLowerCase() === "auto";
  const activeIndexes = autoPython ? activePythonIndexes() : [];
  const localPypi = resolveLocalPypi(options.localPypi, activeIndexes);
  if (autoPython && activeIndexes.some((index) => isLoopbackHost(index)) && !localPypi) {
    logger.info("skipped local Python publish: no active devpi +simple index");
  }
  if (!localRegistry && !localPypi) {
    logger.info("no local registries configured; skipping local publish");
    return { npm: false, python: false };
  }
  verify(options);
  const scratch = join(root, ".tmp");
  mkdirSync(scratch, { recursive: true });
  const stage = mkdtempSync(join(scratch, "local-publish-"));
  try {
    const npm = join(stage, "npm");
    const python = join(stage, "python");
    const selected = [
      ...(localRegistry
        ? [
            {
              name: "npm",
              directory: npm,
              build: () =>
                spawn(root, process.execPath, [
                  localPublishTaskPath("publish.ts"),
                  options.version,
                  "--root",
                  root,
                  "--output",
                  npm,
                  ...(options.reuseCompile ? ["--reuse-compile"] : []),
                ]),
              upload: () =>
                spawn(root, process.execPath, [
                  localPublishTaskPath("publish-npm.ts"),
                  "--directory",
                  npm,
                  "--version",
                  options.version,
                  "--registry",
                  localRegistry,
                ]),
            },
          ]
        : []),
      ...(localPypi
        ? [
            {
              name: "Python",
              directory: python,
              build: () =>
                spawn(root, process.execPath, [
                  localPublishTaskPath("publish-python.ts"),
                  options.version,
                  "--root",
                  options.pythonRoot,
                  "--output",
                  python,
                ]),
              upload: () => spawn(root, ...devpiUpload(localPypi, python)),
            },
          ]
        : []),
    ];
    const checksums: string[] = [];
    logger.info(
      `building ${selected.map((target) => target.name).join(" and ")} for ${options.version}`,
    );
    await runTaskGroup(
      selected.map((target) => target.build),
      (index) => {
        checksums[index] = artifactDigest(selected[index]!.directory);
      },
    );
    verify(options);
    for (const [index, target] of selected.entries()) {
      if (checksums[index] !== artifactDigest(target.directory)) {
        throw new Error(`${target.name} artifacts changed after validation`);
      }
    }
    const complete = new Set<string>();
    try {
      await runTaskGroup(
        selected.map((target) => target.upload),
        (index) => {
          complete.add(selected[index]!.name);
        },
      );
    } catch (cause) {
      const uncertain = selected.map((target) => target.name).filter((name) => !complete.has(name));
      throw new Error(
        `Local ${options.version} upload failed. Completed: ${[...complete].join(", ") || "none"}. Possibly partially published: ${uncertain.join(", ")}. Rerun tasks/local-publish.ts at ${options.head}; do not bump or tag again.`,
        { cause },
      );
    }
    logger.success(`published local workspace ${options.version}`);
    return { npm: Boolean(localRegistry), python: Boolean(localPypi) };
  } finally {
    removeTemporaryTree(stage);
  }
}

/** Retry local publication for the tag at HEAD without repeating the release transaction. */
export const main = await runTaskMain(import.meta, LocalPublishOptionsSchema, async (options) => {
  const { prefix, ...selection } = options;
  const root = taskRoot(options.root);
  const version = readWorkspaceVersion(root);
  const head = captureTaskCommand(root, "git", ["rev-parse", "HEAD"], { check: true });
  const tag = `${prefix}${version}`;
  if (
    captureTaskCommand(root, "git", ["rev-parse", "--verify", `refs/tags/${tag}^{commit}`]) !== head
  ) {
    throw new Error(`Local publication retry requires HEAD to be the commit tagged ${tag}`);
  }
  await publishLocalRelease({ ...selection, root, head, version });
});
