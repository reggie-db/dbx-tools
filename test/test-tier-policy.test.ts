import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { relative, resolve } from "node:path";
import { it } from "node:test";
import {
  selectWorkspaceTests,
  TEST_TIERS,
  workspaceGraph,
  workspaceTestFiles,
  workspaceTestTier,
} from "@dbx-tools/projen";
import type { TasksManifest } from "projen";

const root = resolve(import.meta.dirname, "..");

it("classifies explicit smoke and integration names without historical package exceptions", () => {
  assert.equal(workspaceTestTier("test/consumer.smoke.test.ts"), "smoke");
  assert.equal(workspaceTestTier("test/consumer.smoke.spec.mjs"), "smoke");
  assert.equal(workspaceTestTier("test/api.integration.test.ts"), "integration");
  assert.equal(workspaceTestTier("projen/test/release.test.ts"), "unit");
  assert.equal(workspaceTestTier("test/fake-clock.test.ts"), "unit");
});

it("assigns every maintained workspace test to exactly one generated native runner", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(root, ".projen/tasks.json"), "utf8"),
  ) as TasksManifest;
  const assignments: string[] = [];
  for (const [name, task] of Object.entries(manifest.tasks ?? {})) {
    const tier = TEST_TIERS.find((tier) => name.startsWith(`test:${tier}:`));
    if (!tier) continue;
    for (const step of task.steps ?? []) {
      const files =
        step.execArgs?.[1] === "vitest"
          ? step.execArgs.filter((arg) => /\.(test|spec)\.[cm]?[jt]sx?$/.test(arg))
          : [...(step.exec ?? "").matchAll(/"([^"]+\.(?:test|spec)\.[cm]?[jt]sx?)"/g)].map(
              (match) => match[1]!,
            );
      for (const file of files) {
        const path = relative(root, resolve(root, step.cwd ?? ".", file));
        assert.equal(workspaceTestTier(path), tier, `${name}: ${path}`);
        assignments.push(path);
      }
    }
  }
  assert.equal(new Set(assignments).size, assignments.length, "duplicate root test assignment");
  assert.deepEqual(
    assignments.sort(),
    workspaceTestFiles(root)
      .map((file) => relative(root, file))
      .sort(),
  );
});

it("keeps smoke suites out of routine validation while preserving explicit all-tier tasks", () => {
  const manifest = JSON.parse(
    readFileSync(resolve(root, ".projen/tasks.json"), "utf8"),
  ) as TasksManifest;
  for (const name of ["test", "build"]) {
    const command = manifest.tasks?.[name]?.steps?.find((step) => step.exec)?.exec ?? "";
    assert.doesNotMatch(command, /\btest:smoke\b/, name);
  }
  assert.deepEqual(
    manifest.tasks?.["test:all"]?.steps?.map((step) => step.spawn),
    ["test:unit", "test:integration", "test:smoke", "py:test:all"],
  );
  assert.equal(
    manifest.tasks?.["py:test"]?.steps?.at(-1)?.exec,
    'uv run --no-sync pytest -m "not smoke"',
  );
  assert.equal(manifest.tasks?.py?.steps?.at(-1)?.exec, 'uv run --no-sync pytest -m "not smoke"');
  assert.equal(
    manifest.tasks?.["py:test:smoke"]?.steps?.[0]?.exec,
    'uv run --no-sync pytest -m "smoke"',
  );
});

it("selects exact files and colocated demo tests while requiring an explicit smoke tier", () => {
  const graph = workspaceGraph(root);
  const core = "packages/js/node/core";
  const file = `${core}/test/config-utils.smoke.test.ts`;
  assert.deepEqual(selectWorkspaceTests(root, graph, "focused", [file]), []);
  assert.deepEqual(selectWorkspaceTests(root, graph, "focused", [file], undefined, "smoke"), [
    resolve(root, file),
  ]);
  const ordinary = selectWorkspaceTests(root, graph, "focused", [core]);
  assert.ok(ordinary.length > 0);
  assert.ok(ordinary.every((path) => workspaceTestTier(path) === "unit"));
  const demo = "packages/demo/client/src/__tests__/chat-preferences.test.ts";
  assert.deepEqual(selectWorkspaceTests(root, graph, "focused", [demo]), [resolve(root, demo)]);
});

it("scopes the live-boundary lint policy to correctness tests", () => {
  const config = JSON.parse(
    readFileSync(resolve(root, ".oxlintrc.json"), "utf8").replace(/^\/\/.*\n/, ""),
  ) as {
    overrides?: Array<{
      files: string[];
      excludeFiles?: string[];
      rules: Record<string, unknown>;
    }>;
  };
  const policy = config.overrides?.find((override) => override.rules["no-restricted-imports"]);
  assert.ok(policy);
  assert.ok(policy.files.some((glob) => glob.includes(".{test,spec}.")));
  assert.deepEqual(policy.excludeFiles, ["**/*.smoke.{test,spec}.*"]);
  assert.ok(policy.rules["dbx-tools/no-restricted-syntax"]);
});
