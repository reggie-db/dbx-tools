/** Shared repository constants used by the modular Projen configuration. */

/** npm scope and logical repository name. */
export const SCOPE = "dbx-tools";

/** Generated documentation workspace root. */
export const DOCS_BUILD_ROOT = ".docs-build";

/** Python workspace package root. */
export const PYTHON_ROOT = "packages/py";

/** PythonMonkey version shared by Python runtime packages. */
export const PYTHONMONKEY_REQUIREMENT = "pythonmonkey==1.5.1";

/** Pinned Graphiti upstream release and compatibility constraints. */
export const GRAPHITI_UPSTREAM_RELEASE = {
  version: "0.32.1",
  tag: "v0.32.1",
  tagCommit: "b22ae9eb76e7caeb285396f1838c85ef1c35494e",
  syncCommit: "b22ae9eb76e7caeb285396f1838c85ef1c35494e",
  mcpRequirement: ">=2,<3",
} as const;

if (GRAPHITI_UPSTREAM_RELEASE.tag !== `v${GRAPHITI_UPSTREAM_RELEASE.version}`) {
  throw new Error("Graphiti upstream tag must match the graphiti-core version");
}
