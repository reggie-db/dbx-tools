import assert from "node:assert/strict";
import { chmod, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { projectUtils } from "@dbx-tools/core";
import { standaloneSigningKey } from "@dbx-tools/tunnel";

import { startGateApp } from "../src/tunnel/app.ts";

describe("standalone tunnel gate", () => {
  it("starts without Databricks credentials and keeps its signing key across restarts", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-cli-auth-"));
    const token = process.env.DATABRICKS_TOKEN;
    process.env.DATABRICKS_TOKEN = "not-a-databricks-token";
    try {
      let code = "";
      const config = {
        allow: ["example.com"],
        publicDomain: "alpha.tunnels.example.com",
        publicDomains: ["beta.tunnels.example.com"],
        storage: "sqlite",
        sqlitePath: join(directory, "auth.sqlite"),
        sendCode: async (_email: string, value: string) => {
          code = value;
        },
      } as const;
      const gate = await startGateApp(config);

      const status = await gate.status(new Headers());
      assert.deepEqual(status, {
        authenticated: false,
        enabled: true,
        passkeysEnabled: true,
        passkeyNamePrefix: projectUtils.name(),
      });
      assert.equal(
        gate.isProtectedHost(new Headers({ host: "alpha.tunnels.example.com:443" })),
        true,
      );
      assert.equal(gate.isProtectedHost(new Headers({ host: "beta.tunnels.example.com" })), true);
      assert.equal(gate.isProtectedHost(new Headers({ host: "tunnels.example.com" })), false);
      assert.equal(gate.isProtectedHost(new Headers({ host: "gamma.tunnels.example.com" })), false);
      for (const hostname of ["alpha.tunnels.example.com", "beta.tunnels.example.com"]) {
        const origin = `https://${hostname}`;
        const response = await gate.handler(
          new Request(`${origin}/api/email/auth/passkey/generate-authenticate-options`, {
            headers: { origin },
          }),
        );
        assert.equal(response.status, 200);
        const options = (await response.json()) as { rpId?: string };
        assert.equal(options.rpId, hostname);
      }

      const origin = `https://${config.publicDomain}`;
      const jsonRequest = (path: string, body: unknown) =>
        new Request(`${origin}/api/email/auth${path}`, {
          method: "POST",
          headers: { "content-type": "application/json", origin },
          body: JSON.stringify(body),
        });
      assert.equal(
        (
          await gate.handler(
            jsonRequest("/email-otp/send-verification-otp", {
              email: "user@example.com",
              type: "sign-in",
            }),
          )
        ).status,
        200,
      );
      const verify = await gate.handler(
        jsonRequest("/sign-in/email-otp", { email: "user@example.com", otp: code }),
      );
      assert.equal(verify.status, 200);
      const cookie = verify.headers
        .getSetCookie()
        .map((entry) => entry.split(";")[0])
        .join("; ");
      assert.ok(cookie);
      const keyPath = `${config.sqlitePath}.signing-key`;
      const firstKey = await readFile(keyPath, "utf8");
      assert.equal((await stat(keyPath)).mode & 0o777, 0o600);
      await gate.close();
      const restarted = await startGateApp(config);
      assert.deepEqual(await restarted.status(new Headers()), status);
      assert.equal(await readFile(keyPath, "utf8"), firstKey);
      assert.equal(
        await restarted.session(new Headers({ host: config.publicDomain, cookie })),
        "user@example.com",
      );
      await restarted.close();
    } finally {
      if (token === undefined) delete process.env.DATABRICKS_TOKEN;
      else process.env.DATABRICKS_TOKEN = token;
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("validates private signing keys and rotates them when the cutoff changes", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-key-"));
    const path = join(directory, "auth.sqlite");
    const keyPath = `${path}.signing-key`;
    const configured = process.env.TUNNEL_AUTH_JWT_SECRET;
    delete process.env.TUNNEL_AUTH_JWT_SECRET;
    try {
      const [first, concurrent] = await Promise.all([
        standaloneSigningKey(path, 0),
        standaloneSigningKey(path, 0),
      ]);
      assert.deepEqual(first.key, concurrent.key);
      const rotated = await standaloneSigningKey(path, Date.now() - 1_000);
      assert.notDeepEqual(first.key, rotated.key);
      await chmod(keyPath, 0o644);
      await assert.rejects(standaloneSigningKey(path, 0), /private regular file/);
      await rm(keyPath);
      await writeFile(keyPath, '{"secret":"bad","cutoffMs":0}', { mode: 0o600 });
      await assert.rejects(standaloneSigningKey(path, 0));
      await rm(keyPath);
      const other = join(directory, "other.json");
      await writeFile(other, "{}", { mode: 0o600 });
      await symlink(other, keyPath);
      await assert.rejects(standaloneSigningKey(path, 0), /private regular file/);
    } finally {
      if (configured === undefined) delete process.env.TUNNEL_AUTH_JWT_SECRET;
      else process.env.TUNNEL_AUTH_JWT_SECRET = configured;
      await rm(directory, { recursive: true, force: true });
    }
  });
});
