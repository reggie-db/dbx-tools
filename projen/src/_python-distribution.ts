import { basename } from "node:path";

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
