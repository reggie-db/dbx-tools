/** Root lint and formatting task configuration. */

import type { projectJs } from "@dbx-tools/projen";
import { javascript } from "projen";

const FORMAT_PATHS = [
  ".projenrc.ts",
  "projenrc",
  "projen",
  "packages",
  "scripts",
  "branding",
  "docs",
  ".github",
  ".vscode",
  "*.json",
  "*.md",
] as const;

/** Configure repository lint and format checks over explicit source roots. */
export function configureLint(root: projectJs.DBXToolsNodeProject): void {
  const eslint = javascript.Eslint.of(root)!;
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
