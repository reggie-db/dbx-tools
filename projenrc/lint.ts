/** Root lint and formatting task configuration. */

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
  eslint.eslintTask.env("NODE_OPTIONS", "--max-old-space-size=12288");
  eslint.addLintPattern(".projenrc.ts");
  eslint.addLintPattern("projenrc");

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
