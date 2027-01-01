import { describe, expect, test } from "bun:test";
import { chmod, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

import { exec } from "@dbx-tools/core";

function alive(pid: number): boolean {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

describe.skipIf(process.platform === "win32")("server process", () => {
  test("does not keep the script alive and dies with it", async () => {
    const directory = await mkdtemp(join(tmpdir(), "model-local-"));
    try {
      const executable = join(directory, "ollama");
      const pidFile = join(directory, "pid");
      await writeFile(executable, '#!/bin/sh\necho $$ > "$PID_FILE"\nexec sleep 60\n');
      await chmod(executable, 0o755);
      await exec.spawn(
        process.execPath,
        [join(import.meta.dir, "fixtures", "serve-child.ts"), executable, pidFile],
        { stdin: "ignore", check: true, timeout: 20_000 },
      );
      const pid = Number((await readFile(pidFile, "utf8")).trim());
      for (let attempt = 0; attempt < 100 && alive(pid); attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      expect(alive(pid)).toBe(false);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });
});
