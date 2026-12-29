import { basename } from "node:path";
import type { publishPythonProjects } from "./python-packaging.ts";

/** Both local devpi paths upload the checked distributions with the selected index. */
export function devpiUpload(
  options: Pick<Parameters<typeof publishPythonProjects>[0], "publishUrl" | "indexUrl" | "dryRun">,
  output: string,
) {
  return [
    "uvx",
    [
      "--from",
      "devpi-client",
      "devpi",
      "upload",
      "--index",
      options.publishUrl,
      "--from-dir",
      ...(options.dryRun ? ["--dry-run"] : []),
      output,
    ],
    { env: { ...process.env, UV_DEFAULT_INDEX: options.indexUrl } },
  ] as const;
}

/** Read a normalized project name only from a distribution at the expected version. */
export function pythonDistributionName(file: string, version: string): string {
  const name = basename(file);
  const sourceSuffix = `-${version}.tar.gz`;
  if (name.endsWith(sourceSuffix)) {
    return name.slice(0, -sourceSuffix.length).replaceAll("_", "-").toLowerCase();
  }
  if (name.endsWith(".whl")) {
    const marker = `-${version}-`;
    const markerIndex = name.lastIndexOf(marker);
    if (markerIndex > 0) {
      return name.slice(0, markerIndex).replaceAll("_", "-").toLowerCase();
    }
  }
  throw new Error(`Python distribution ${name} does not carry release version ${version}`);
}
