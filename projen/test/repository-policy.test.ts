import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { it } from "node:test";
import type { TasksManifest } from "projen";

const root = resolve(import.meta.dir, "../..");

it("runs the fast README policy gate before the Projen-owned release validation", () => {
  const { tasks } = JSON.parse(
    readFileSync(resolve(root, ".projen/tasks.json"), "utf8"),
  ) as TasksManifest;
  const [preflight, command] = tasks?.release?.steps ?? [];
  assert.equal(preflight?.spawn, "release:preflight");
  assert.deepEqual(tasks?.[preflight.spawn]?.steps, [{ spawn: "docs:check-readme-policy" }]);
  assert.deepEqual(tasks?.["docs:check-readme-policy"]?.steps, [
    {
      exec: "bun test --no-orphans --isolate --timeout=0 docs/scripts/repository-docs.test.mjs",
    },
  ]);
  assert.ok(command, "the release command must follow the preflight");
  assert.ok(command.execArgs?.some((arg) => arg.endsWith("/tasks/release.ts")));
  const validationTasks = command.execArgs?.flatMap((arg, index, args) =>
    arg === "--validate" ? [args[index + 1]] : [],
  );
  assert.deepEqual(validationTasks, ["test", "compile"]);
  assert.equal(command.receiveArgs, true);
});

it("does not give a direct package script a duplicate Projen task owner", () => {
  const manifest = JSON.parse(readFileSync(resolve(root, "package.json"), "utf8")) as {
    scripts: Record<string, string>;
  };
  const tasks = JSON.parse(readFileSync(resolve(root, ".projen/tasks.json"), "utf8")) as {
    tasks: Record<string, unknown>;
  };
  const directScripts = Object.entries(manifest.scripts)
    .filter(([name, command]) => command !== `projen ${name}`)
    .map(([name]) => name);
  const duplicateOwners = directScripts.filter((name) => name in tasks.tasks);
  assert.deepEqual(duplicateOwners, []);
});
