import { chmodSync, existsSync, lstatSync, readdirSync, rmSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { relativePathWithin, spawnSync } from "@dbx-tools/core";

/** Remove a private staging directory even if a package supplied read-only directories. */
export function removeTemporaryTree(root: string): void {
  if (!existsSync(root)) return;
  const makeWritable = (directory: string): void => {
    chmodSync(directory, 0o700);
    for (const entry of readdirSync(directory, { withFileTypes: true })) {
      if (entry.isDirectory()) makeWritable(join(directory, entry.name));
    }
  };
  makeWritable(root);
  rmSync(root, { recursive: true, force: true });
}

/** Reject destructive packaging destinations that overlap workspace source. */
export function assertPackagingOutput(
  workspace: string,
  output: string,
  sourceDirectories: readonly string[],
): void {
  const root = resolve(workspace);
  const destination = resolve(output);
  const relative = relativePathWithin(root, destination);
  if (!relative) {
    throw new Error("Release output must be a non-root directory inside the workspace");
  }
  let ancestor = root;
  for (const segment of relative.split(sep)) {
    ancestor = join(ancestor, segment);
    if (lstatSync(ancestor, { throwIfNoEntry: false })?.isSymbolicLink()) {
      throw new Error(`Release output must not follow a symbolic link: ${ancestor}`);
    }
  }
  for (const source of [join(root, ".git"), ...sourceDirectories]) {
    const directory = resolve(source);
    if (
      relativePathWithin(directory, destination) !== undefined ||
      relativePathWithin(destination, directory) !== undefined
    ) {
      throw new Error(`Release output overlaps source directory: ${directory}`);
    }
  }
  const listed = spawnSync(
    "git",
    [
      "--literal-pathspecs",
      "ls-files",
      "--cached",
      "--others",
      "--exclude-standard",
      "-z",
      "--",
      relative,
    ],
    { cwd: root, stdin: "ignore", stdout: "capture", stderr: "capture" },
  );
  if (listed.exitCode !== 0 && existsSync(join(root, ".git"))) {
    throw new Error("Could not verify release output against workspace source");
  }
  if (listed.exitCode === 0 && listed.stdout.length > 0) {
    throw new Error("Release output contains tracked or non-ignored workspace source");
  }
}
