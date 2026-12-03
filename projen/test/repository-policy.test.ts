import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { it } from "node:test";

const root = resolve(import.meta.dir, "../..");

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
