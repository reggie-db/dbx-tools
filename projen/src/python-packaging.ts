/** Side-effect-free Python workspace distribution packaging. */
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { projectUtils, temporaryDirectorySync } from "@dbx-tools/core";
import { parse, stringify } from "smol-toml";
import { assertPackagingOutput, removeTemporaryTree } from "./_packaging-output.ts";
import { devpiUpload, pythonDistributionName } from "./_python-upload.ts";
import { runTaskCommand } from "./_task-command.ts";
import { preparePythonProjectForPublication, pythonProjectInfo } from "./python-release.ts";

interface PythonProjectFile extends ReturnType<typeof pythonProjectInfo> {
  readonly directory: string;
  readonly path: string;
  readonly source: string;
}

/** Python wheel and source archives accepted by Twine and package indexes. */
export function pythonDistributionPaths(directory: string): string[] {
  return readdirSync(directory)
    .filter((file) => file.endsWith(".whl") || file.endsWith(".tar.gz"))
    .sort()
    .map((file) => join(directory, file));
}

function pythonProjects(root: string): PythonProjectFile[] {
  const packageFiles = readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => resolve(root, entry.name, "pyproject.toml"))
    .filter(existsSync)
    .sort();
  const allProjects: PythonProjectFile[] = packageFiles.map((path) => {
    const source = readFileSync(path, "utf8");
    const info = pythonProjectInfo(source, { parse });
    return {
      directory: basename(resolve(path, "..")),
      name: info.name,
      version: info.version,
      path,
      private: info.private,
      source,
    };
  });
  return allProjects;
}

/** Build and upload every selected public Python workspace distribution. */
export function publishPythonProjects(options: {
  readonly dryRun?: boolean;
  readonly indexUrl: string;
  readonly publishUrl: string;
  readonly root: string;
  readonly version: string;
}): void {
  const output = temporaryDirectorySync("projen-python-publish-");
  try {
    buildPythonProjectsInternal({ ...options, output }, true);
    runTaskCommand(process.cwd(), ...devpiUpload(options, output));
  } finally {
    removeTemporaryTree(output);
  }
}

/** Build the exact Python release distributions without publishing them. */
export function buildPythonProjects(options: {
  readonly allowEmpty?: boolean;
  readonly output: string;
  readonly packages?: readonly string[];
  /** Place each package's artifacts in its directory beneath output. */
  readonly packageDirectories?: boolean;
  readonly root: string;
  readonly version: string;
}): void {
  buildPythonProjectsInternal(options, false);
}

function buildPythonProjectsInternal(
  options: Parameters<typeof buildPythonProjects>[0],
  allowOutputOutsideWorkspace: boolean,
): void {
  const root = resolve(options.root);
  const output = resolve(options.output);
  const workspace = projectUtils.root(root) ?? dirname(root);
  const allProjects = pythonProjects(root);
  const requested = new Set(options.packages ?? []);
  const missing = [...requested].filter(
    (directory) => !allProjects.some((project) => project.directory === directory),
  );
  if (missing.length > 0) throw new Error(`Unknown Python packages: ${missing.join(", ")}`);
  const projects = allProjects.filter(
    (project) => !project.private && (requested.size === 0 || requested.has(project.directory)),
  );
  if (projects.length === 0 && !options.allowEmpty) {
    throw new Error(`No Python packages found under ${root}`);
  }
  const prepared = projects.map((project) => ({
    project,
    source: preparePythonProjectForPublication(project.source, {
      packages: allProjects,
      toml: { parse, stringify },
      version: options.version,
    }),
  }));
  if (!allowOutputOutsideWorkspace) {
    assertPackagingOutput(
      workspace,
      output,
      allProjects.map((project) => dirname(project.path)),
    );
  }
  rmSync(output, { recursive: true, force: true });
  if (projects.length === 0) {
    mkdirSync(output, { recursive: true });
    return;
  }

  const temporaryRoot = temporaryDirectorySync("projen-python-release-");
  try {
    mkdirSync(output, { recursive: true });
    for (const { project, source } of prepared) {
      const packageRoot = join(temporaryRoot, project.directory);
      cpSync(dirname(project.path), packageRoot, { recursive: true });
      const manifestPath = join(packageRoot, "pyproject.toml");
      chmodSync(manifestPath, 0o644);
      writeFileSync(manifestPath, source);
      const packageOutput = options.packageDirectories ? join(output, project.directory) : output;
      const previous = new Set(
        existsSync(packageOutput) ? pythonDistributionPaths(packageOutput) : [],
      );
      runTaskCommand(root, "uv", ["build", "--out-dir", packageOutput, packageRoot]);
      const built = pythonDistributionPaths(packageOutput).filter((file) => !previous.has(file));
      const name = project.name.replace(/[-_.]+/g, "-").toLowerCase();
      if (
        !built.some((file) => file.endsWith(".whl")) ||
        !built.some((file) => file.endsWith(".tar.gz")) ||
        built.some((file) => pythonDistributionName(file, options.version) !== name)
      ) {
        throw new Error(`Expected a wheel and sdist for ${project.name}==${options.version}`);
      }
    }
    const distributions = options.packageDirectories
      ? projects.flatMap((project) => pythonDistributionPaths(join(output, project.directory)))
      : pythonDistributionPaths(output);
    if (distributions.length === 0) {
      throw new Error(`No Python distributions found in ${output}`);
    }
    runTaskCommand(process.cwd(), "uvx", ["twine", "check", ...distributions]);
  } finally {
    removeTemporaryTree(temporaryRoot);
  }
}
