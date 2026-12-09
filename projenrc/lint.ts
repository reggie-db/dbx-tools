/** Root lint and formatting task configuration. */

import { relative } from "node:path";
import type { projectJs } from "@dbx-tools/projen";
import { javascript } from "projen";

const FORMAT_PATHS = [
  ".projenrc.ts",
  '"projenrc/**/*.ts"',
  '"projen/{src,tasks,test}/**/*.ts"',
  '"packages/**/{src,test,bin,client,server,shared}/**/*.{ts,tsx,js,mjs,cjs,json,css,html}"',
  '"packages/**/package.json"',
  '"scripts/**/*.{ts,js,mjs,json}"',
  '"branding/**/*.{js,mjs,json,yaml,yml}"',
  '"docs/scripts/**/*.{js,mjs,json}"',
  '"docs/*.json"',
  "package.json",
] as const;

/** Configure repository lint and format checks over explicit source roots. */
export function configureLint(root: projectJs.DBXToolsNodeProject): void {
  const eslint = javascript.Eslint.of(root)!;
  eslint.eslintTask.env("NODE_OPTIONS", "--max-old-space-size=8192");
  eslint.addLintPattern(".projenrc.ts");
  eslint.addLintPattern("projenrc");
  // The native Projen task owns the ESLint flags and file patterns. Execute
  // those same flags against bounded workspace groups so TypeScript's project
  // service does not retain every package program in one Node heap.
  const nativeArgs = eslint.eslintTask.steps[0]?.execArgs;
  if (!nativeArgs) throw new Error("Projen ESLint task has no executable arguments.");
  const patterns = eslint.lintPatterns.flatMap((pattern) =>
    pattern === "packages/js"
      ? root.subprojects
          .map((project) => relative(root.outdir, project.outdir))
          .filter((path) => path.startsWith("packages/js/"))
      : [pattern],
  );
  const commonArgs = nativeArgs.slice(0, -eslint.lintPatterns.length);
  eslint.eslintTask.reset();
  for (let start = 0; start < patterns.length; start += 1) {
    eslint.eslintTask.execArgs([...commonArgs, ...patterns.slice(start, start + 1)], {
      receiveArgs: true,
    });
  }

  const formatCommand = `prettier ${FORMAT_PATHS.join(" ")}`;
  const formatTask = root.tasks.tryFind("format")!;
  formatTask.reset();
  formatTask.exec(`${formatCommand} --write`, { receiveArgs: true });
  root.addTask("format:check", {
    description: "Check formatting across repository source roots",
    exec: `${formatCommand} --check`,
    receiveArgs: true,
  });
}
