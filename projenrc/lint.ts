/** Root lint and formatting task configuration. */

import { oxlint, type projectJs } from "@dbx-tools/projen";

const FORMAT_PATHS = [
  ".projenrc.ts",
  '"projenrc/**/*.ts"',
  '"projen/{src,tasks,test}/**/*.ts"',
  '"projen/oxlint/**/*.js"',
  '"packages/**/{src,test,bin,client,server,shared}/**/*.{ts,tsx,js,mjs,cjs,json,css,html}"',
  '"packages/**/package.json"',
  '"scripts/**/*.{ts,js,mjs,json}"',
  '"test/**/*.{ts,tsx}"',
  '"branding/**/*.{js,mjs,json,yaml,yml}"',
  '"docs/scripts/**/*.{js,mjs,json}"',
  '"docs/*.json"',
  "package.json",
] as const;

/** Configure repository lint and format checks over explicit source roots. */
export function configureLint(root: projectJs.DBXToolsNodeProject): void {
  const lint = oxlint.Oxlint.of(root)!;
  // Native lint rules guard direct live boundaries. Indirect library startup
  // still needs semantic review when adding or changing a test.
  const smokeMessage = "Use a *.smoke.test.* suite for live processes, listeners, and clocks.";
  lint.addOverride({
    files: ["**/*.{test,spec}.{js,jsx,ts,tsx,mjs,cjs,mts,cts}"],
    excludeFiles: ["**/*.smoke.{test,spec}.*"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          paths: [
            ...["child_process", "worker_threads", "cluster", "timers", "timers/promises"].flatMap(
              (name) =>
                [name, `node:${name}`].map((name) => ({
                  name,
                  allowTypeImports: true,
                  message: smokeMessage,
                })),
            ),
            {
              name: "@dbx-tools/core",
              importNames: ["spawn", "spawnSync", "exec"],
              allowTypeImports: true,
              message: smokeMessage,
            },
            ...["http", "https", "http2", "net", "tls", "dgram"].flatMap((name) =>
              [name, `node:${name}`].map((name) => ({
                name,
                importNames: [
                  "createServer",
                  "createSecureServer",
                  "createConnection",
                  "connect",
                  "createSocket",
                  "Server",
                  "Socket",
                ],
                allowTypeImports: true,
                message: smokeMessage,
              })),
            ),
          ],
        },
      ],
      [`${oxlint.OXLINT_PLUGIN_NAME}/no-restricted-syntax`]: [
        "error",
        {
          selector: "CallExpression[callee.name=/^(setTimeout|setInterval)$/]",
          message: smokeMessage,
        },
        {
          selector:
            "CallExpression[callee.object.name=/^(globalThis|window)$/][callee.property.name=/^(setTimeout|setInterval)$/]",
          message: smokeMessage,
        },
        {
          selector:
            "CallExpression[callee.object.name='Bun'][callee.property.name=/^(spawn|spawnSync|serve|sleep|sleepSync|build)$/]",
          message: smokeMessage,
        },
        {
          selector: "CallExpression[callee.object.name='Atomics'][callee.property.name='wait']",
          message: smokeMessage,
        },
        {
          selector: "NewExpression[callee.name=/^(Worker|WebSocket)$/]",
          message: smokeMessage,
        },
      ],
    },
  });
  lint.addLintPattern(".projenrc.ts");
  lint.addLintPattern("projenrc");
  lint.addLintPattern("test");
  lint.addLintPattern("scripts");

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
