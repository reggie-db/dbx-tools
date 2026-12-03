/** Python workspace, Graphiti synchronization, and Python smoke tasks. */

import { projectJs, projectPy } from "@dbx-tools/projen";

import { GRAPHITI_UPSTREAM_RELEASE, PYTHONMONKEY_REQUIREMENT, PYTHON_ROOT } from "./constants.ts";
import { GRAPHITI_PATCHES } from "./python-graphiti-patches.ts";

/** Python package declarations managed by the root uv workspace. */
const PYTHON_PACKAGES: projectPy.PythonPackageOptions[] = [
  {
    directory: "node-runtime",
    description: "Shared PythonMonkey runtime and lazy Node.js bootstrap",
    dependencies: ["databricks-sdk>=0.171,<1"],
    nodeRuntime: true,
    scripts: {
      "dbx-tools-node-runtime": "dbx_tools.node_runtime.__main__:main",
    },
  },
  {
    directory: "graphiti",
    description: "Unified Graphiti REST, MCP, model routing, and PostgreSQL graph runtime",
    dependencies: [
      "asyncpg>=0.30,<1",
      "fastapi>=0.115,<1",
      `graphiti-core==${GRAPHITI_UPSTREAM_RELEASE.version}`,
      "httpx>=0.28,<1",
      `mcp${GRAPHITI_UPSTREAM_RELEASE.mcpRequirement}`,
      "openai>=2.41",
      "platformdirs>=4,<5",
      "post-graph>=1.16,<2",
      "pydantic-settings>=2,<3",
      "pyyaml>=6,<7",
      "typing-extensions>=4,<5",
      "uvicorn>=0.44",
    ],
    optionalDependencies: {
      dev: ["embedded-postgres>=18.6.3,<19", PYTHONMONKEY_REQUIREMENT],
    },
    sync: [
      {
        name: "graphiti_server",
        source: `graph-service @ git+https://github.com/getzep/graphiti.git@${GRAPHITI_UPSTREAM_RELEASE.syncCommit}#subdirectory=server`,
        include: ["graph_service/**/*.py"],
      },
      {
        name: "graphiti_mcp",
        source: `mcp-server @ git+https://github.com/getzep/graphiti.git@${GRAPHITI_UPSTREAM_RELEASE.syncCommit}#subdirectory=mcp_server/src`,
        include: [
          "graphiti_mcp_server.py",
          "config/**/*.py",
          "models/**/*.py",
          "services/**/*.py",
          "utils/**/*.py",
        ],
        replace: Object.fromEntries(GRAPHITI_PATCHES.map(({ find, replace }) => [find, replace])),
      },
    ],
    nodeBindings: [
      {
        package: "@dbx-tools/shared-core",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/shared-model",
      },
      {
        package: "@dbx-tools/shared-graphiti",
      },
      {
        package: "@dbx-tools/auth",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/model",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/lakebase",
        modules: ["bindings"],
      },
      {
        package: "@dbx-tools/postgres",
        modules: ["bindings"],
      },
    ],
  },
];

/** Configure the Python workspace and Graphiti-specific repository tasks. */
export function configurePython(root: projectJs.DBXToolsNodeProject): void {
  new projectPy.DBXToolsPythonWorkspace(root, {
    root: PYTHON_ROOT,
    packages: PYTHON_PACKAGES,
    dependencies: ["dbx-tools-graphiti"],
    devDependencies: [PYTHONMONKEY_REQUIREMENT],
    requiresPython: ">=3.11,<4",
    ruffTarget: "py311",
    workflowPythonVersion: "3.11",
    indexStrategy: "unsafe-best-match",
    lintPaths: ["packages/py"],
    ruffExcludes: ["packages/py/graphiti/src/dbx_tools/graphiti/postgraph"],
    release: true,
  });
  root.testTask.spawn(root.tasks.tryFind("py:lint")!);
  root.addTask("graphiti:smoke:embedded", {
    exec: "cd packages/py/graphiti && uv run --extra dev python smoke/postgraph_restart.py",
    description: "Smoke-test the embedded PostGraph driver and restart persistence",
  });
  root.addTask("graphiti:smoke:mastra", {
    exec: "bun packages/js/node/appkit-memory/smoke/mastra-tool.ts",
    description: "Smoke-test the memory plugin through its lazy Graphiti fallback",
    receiveArgs: true,
  });
  root.addTask("graphiti:sync:verify-tag", {
    exec:
      "bun projen/tasks/graphiti-verify-tag.ts " +
      GRAPHITI_UPSTREAM_RELEASE.tag +
      " " +
      GRAPHITI_UPSTREAM_RELEASE.tagCommit,
    description: "Verify the Graphiti sync commit matches its release tag",
  });
}
