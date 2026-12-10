/** Workspace fixture shared by the dev-watch tests. */
import { mkdirSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Minimal workspace: `@fixture/app` serves `server/server.ts`, which imports a
 * shared module and `@fixture/lib`; `@fixture/ui` is a client-only dependency.
 */
export function writeAppFixture(root: string): void {
  writeFileSync(join(root, "package.json"), '{"name":"fixture-root","private":true}\n');
  writeFileSync(
    join(root, "pnpm-workspace.yaml"),
    'packages:\n  - "packages/app"\n  - "packages/lib"\n  - "packages/ui"\n',
  );
  const files: Record<string, string> = {
    "packages/app/package.json":
      '{"name":"@fixture/app","dependencies":{"@fixture/lib":"workspace:*","@fixture/ui":"workspace:*"}}\n',
    "packages/app/server/server.ts":
      'import { label } from "../shared/contract.ts";\nimport { lib } from "@fixture/lib";\nexport const server = `${label}:${lib}`;\n',
    "packages/app/server/not-imported.ts": "export {};\n",
    "packages/app/shared/contract.ts": 'export const label = "contract";\n',
    "packages/app/shared/appkit-types/serving.d.ts": "export {};\n",
    "packages/app/client/src/App.tsx": "export const App = () => null;\n",
    "packages/app/client/vite.config.ts":
      'import { plugin } from "../shared/vite-plugin.ts";\nexport default { plugins: [plugin] };\n',
    "packages/app/shared/vite-plugin.ts": "export const plugin = {};\n",
    "packages/app/databricks.yml": "bundle: {}\n",
    "packages/lib/package.json": '{"name":"@fixture/lib","main":"src/index.ts"}\n',
    "packages/lib/src/index.ts": 'export const lib = "lib";\n',
    "packages/ui/package.json": '{"name":"@fixture/ui","main":"src/index.ts"}\n',
    "packages/ui/src/index.ts": 'export const ui = "ui";\n',
  };
  for (const [path, content] of Object.entries(files)) {
    mkdirSync(join(root, path, ".."), { recursive: true });
    writeFileSync(join(root, path), content);
  }
  mkdirSync(join(root, "node_modules/@fixture"), { recursive: true });
  for (const name of ["lib", "ui"]) {
    symlinkSync(join(root, "packages", name), join(root, "node_modules/@fixture", name), "dir");
  }
}
