#!/usr/bin/env bun

const [tag, expected] = process.argv.slice(2);
if (!tag || !expected) {
  throw new Error("Usage: graphiti-verify-tag.ts <tag> <commit>");
}

const result = Bun.spawnSync([
  "git",
  "ls-remote",
  "https://github.com/getzep/graphiti.git",
  `refs/tags/${tag}`,
]);
if (result.exitCode !== 0) throw new Error(result.stderr.toString());
const actual = result.stdout.toString().trim().split(/\s+/)[0];
if (actual !== expected) {
  throw new Error(`Graphiti tag resolved to ${actual}, expected ${expected}`);
}
