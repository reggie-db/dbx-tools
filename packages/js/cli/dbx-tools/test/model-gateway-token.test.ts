import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import { createBearerToken, loadOrCreateBearerTokenFile } from "../src/model-gateway/token.ts";

describe("model gateway bearer-token file", () => {
  it("creates one secure token through concurrent check-lock-check calls", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-model-gateway-token-"));
    const path = join(directory, "missing", "token");
    try {
      const tokens = await Promise.all(
        Array.from({ length: 4 }, () => loadOrCreateBearerTokenFile(path)),
      );

      assert.equal(new Set(tokens).size, 1);
      assert.match(tokens[0] ?? "", /^[A-Za-z0-9_-]{43}$/);
      assert.equal((await readFile(path, "utf8")).trim(), tokens[0]);
      if (process.platform !== "win32") {
        assert.equal((await stat(path)).mode & 0o777, 0o600);
        assert.equal((await stat(join(directory, "missing"))).mode & 0o077, 0);
      }
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("replaces an empty token file and fixes its permissions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-model-gateway-token-"));
    const path = join(directory, "token");
    try {
      await writeFile(path, "\n", { mode: 0o666 });
      const token = await loadOrCreateBearerTokenFile(path);

      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.equal((await readFile(path, "utf8")).trim(), token);
      if (process.platform !== "win32") assert.equal((await stat(path)).mode & 0o777, 0o600);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("preserves an existing token and fixes its permissions", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-model-gateway-token-"));
    const path = join(directory, "token");
    try {
      await writeFile(path, "existing-token\n", { mode: 0o666 });
      assert.equal(await loadOrCreateBearerTokenFile(path), "existing-token");
      assert.equal((await readFile(path, "utf8")).trim(), "existing-token");
      if (process.platform !== "win32") assert.equal((await stat(path)).mode & 0o777, 0o600);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("generates a base64url bearer token", () => {
    assert.match(createBearerToken(), /^[A-Za-z0-9_-]{43}$/);
  });
});
