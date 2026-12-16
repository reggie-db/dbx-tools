import { mkdtemp, readdir, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

import { spawn } from "@dbx-tools/core";
import { log } from "@dbx-tools/shared-core";

const logger = log.logger("cli:service");

/**
 * Optional native addons that dependencies load behind a guarded dynamic import. Bun cannot
 * bundle an addon whose `.node` binary was never built, and each importer falls back when the
 * package is absent, so these stay out of the compiled executable.
 */
export const OPTIONAL_NATIVE_PACKAGES: readonly string[] = ["fs-ext"];

/**
 * Build script run by Bun for compiles that must stub absent optional peers.
 *
 * `bun build --compile` hoists the external imports of lazily loaded modules to startup, so an
 * absent optional peer left external stops the executable before its first line runs. The
 * programmatic build resolves those imports to a module that throws only when it is evaluated,
 * which preserves the guarded dynamic import's failure path.
 */
const STUB_BUILD_SCRIPT = `
const config = JSON.parse(process.env.DBX_TOOLS_COMPILE_CONFIG);
const absent = (path) => config.stub.some((name) => path === name || path.startsWith(name + "/"));
const result = await Bun.build({
  entrypoints: [config.entrypoint],
  compile: { outfile: config.output, autoloadPackageJson: true },
  external: config.external,
  define: config.define,
  plugins: [{
    name: "absent-optional-peers",
    setup(build) {
      build.onResolve({ filter: /^[^./]/ }, (args) =>
        absent(args.path) ? { path: args.path, namespace: "absent-peer" } : undefined);
      build.onLoad({ filter: /.*/, namespace: "absent-peer" }, (args) => ({
        contents: "module.exports = {}; throw new Error(" +
          JSON.stringify("optional peer " + args.path + " is not installed") + ");",
        loader: "js",
      }));
    },
  }],
});
if (!result.success) {
  for (const log of result.logs) console.error(String(log));
  process.exit(1);
}
`;

/**
 * Compile an entrypoint while containing Bun's intermediate executables.
 *
 * `stub` names optional peers that are not installed; their imports resolve to a module that
 * throws when evaluated instead of staying external.
 */
export async function compileWithBun(
  bunExecutable: string,
  entrypoint: string,
  output: string,
  workingDirectory: string,
  externalPackages: readonly string[] = [],
  temporaryDirectory: string = tmpdir(),
  define: Readonly<Record<string, string>> = {},
  stub: readonly string[] = [],
): Promise<void> {
  const absoluteEntrypoint = resolve(workingDirectory, entrypoint);
  const absoluteOutput = resolve(workingDirectory, output);
  const before = await bunBuildArtifacts(workingDirectory);
  const compileDirectory = await mkdtemp(join(temporaryDirectory, "dbx-tools-bun-compile-"));
  logger.info("compiling service executable with Bun", {
    entrypoint: absoluteEntrypoint,
    output: absoluteOutput,
  });
  try {
    const external = [...new Set([...externalPackages, ...OPTIONAL_NATIVE_PACKAGES])];
    if (stub.length > 0) {
      const script = join(compileDirectory, "build.mjs");
      await writeFile(script, STUB_BUILD_SCRIPT);
      await spawn(bunExecutable, [script], {
        check: true,
        cwd: compileDirectory,
        env: {
          ...process.env,
          DBX_TOOLS_COMPILE_CONFIG: JSON.stringify({
            entrypoint: absoluteEntrypoint,
            output: absoluteOutput,
            external,
            define,
            stub,
          }),
        },
        stdin: "ignore",
        stdout: "capture",
        stderr: "capture",
      });
    } else {
      await spawn(
        bunExecutable,
        [
          "build",
          absoluteEntrypoint,
          "--compile",
          "--compile-autoload-package-json",
          "--outfile",
          absoluteOutput,
          ...external.flatMap((dependency) => ["--external", dependency]),
          ...Object.entries(define).flatMap(([key, value]) => ["--define", `${key}=${value}`]),
        ],
        {
          check: true,
          cwd: compileDirectory,
          stdin: "ignore",
          stdout: "capture",
          stderr: "capture",
        },
      );
    }
    logger.info("service executable compiled", {
      entrypoint: absoluteEntrypoint,
      output: absoluteOutput,
    });
  } finally {
    try {
      for (const artifact of await bunBuildArtifacts(workingDirectory)) {
        if (!before.has(artifact)) {
          await rm(join(workingDirectory, artifact), {
            recursive: true,
            force: true,
          });
        }
      }
    } finally {
      await rm(compileDirectory, { recursive: true, force: true });
    }
  }
}

async function bunBuildArtifacts(directory: string): Promise<Set<string>> {
  return new Set(
    (await readdir(directory))
      .filter((name) => name.startsWith(".") && name.endsWith(".bun-build"))
      .sort(),
  );
}
