import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";

import { type ArtifactTools, writeOpenapiArtifacts } from "../src/artifacts.ts";
import type { ArtifactPlan } from "../src/types.ts";

const TOOLS: ArtifactTools = {
  validate: () => undefined,
  optimize: () => undefined,
};

function document(title: string): Record<string, unknown> {
  return {
    openapi: "3.0.3",
    info: { title, version: "1.0.0" },
    paths: {},
    components: {
      securitySchemes: {
        bearerAuth: { type: "http", scheme: "bearer" },
      },
      schemas: {},
    },
  };
}

function plan(root: string, output: string): ArtifactPlan {
  return {
    output,
    document: document(output),
    rustSpecPath: join(root, "rust", output, "openapi.json"),
  };
}

function seedOldArtifacts(value: ArtifactPlan): void {
  mkdirSync(join(value.rustSpecPath, ".."), { recursive: true });
  writeFileSync(value.rustSpecPath, "old-rust");
}

test("preserves all existing outputs when a staged build fails", async () => {
  const root = mkdtempSync(join(tmpdir(), "databricks-openapi-preserve-"));
  try {
    const first = plan(root, "first");
    const second = plan(root, "second");
    seedOldArtifacts(first);
    seedOldArtifacts(second);
    let optimized = 0;

    await assert.rejects(
      writeOpenapiArtifacts([first, second], {
        ...TOOLS,
        optimize: () => {
          optimized += 1;
          if (optimized === 2) throw new Error("spec optimization failed");
        },
      }),
      /spec optimization failed/,
    );

    assert.equal(readFileSync(first.rustSpecPath, "utf8"), "old-rust");
    assert.equal(readFileSync(second.rustSpecPath, "utf8"), "old-rust");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("repeated generation preserves byte-identical JSON files", async () => {
  const root = mkdtempSync(join(tmpdir(), "databricks-openapi-repeat-"));
  try {
    const value = plan(root, "widgets");
    await writeOpenapiArtifacts([value], TOOLS);
    const first = readFileSync(value.rustSpecPath);
    const firstStat = statSync(value.rustSpecPath, { bigint: true });

    await writeOpenapiArtifacts([value], TOOLS);
    const second = readFileSync(value.rustSpecPath);
    const secondStat = statSync(value.rustSpecPath, { bigint: true });

    assert.deepEqual(first, second);
    assert.equal(secondStat.ino, firstStat.ino);
    assert.equal(secondStat.mtimeNs, firstStat.mtimeNs);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});
