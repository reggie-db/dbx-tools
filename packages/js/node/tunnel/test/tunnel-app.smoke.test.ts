import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { chmod, mkdtemp, readFile, rm, stat, symlink, writeFile } from "node:fs/promises";
import { createServer, type IncomingHttpHeaders } from "node:http";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { configUtils, projectUtils } from "@dbx-tools/core";
import { isRecord } from "@dbx-tools/shared-core";
import getPort from "get-port";
import { SignJWT } from "jose";

import { standaloneSigningKey } from "../src/signing-key.ts";
import { startGateApp } from "../src/standalone/gate-app.ts";
import { startProxy } from "../src/standalone/gate-proxy.ts";

describe("standalone tunnel gate", () => {
  it("fails a malformed named key before creating auth storage", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-missing-jwt-"));
    const saved = { ...process.env };
    const lookup = spyOn(configUtils, "resolveValueAsync").mockResolvedValue("too-short");
    delete process.env.DATABRICKS_CONFIG_PROFILE;
    delete process.env.DATABRICKS_PROFILE;
    process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
    process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
    try {
      const config = {
        jwtSecretName: `MISSING_JWT_${randomBytes(8).toString("hex")}`,
        publicDomain: "missing.tunnels.example.com",
        sqlitePath: join(directory, "auth.sqlite"),
        sendCode: async () => undefined,
      };
      await assert.rejects(startGateApp(config), /at least 32/);
      await assert.rejects(stat(config.sqlitePath), { code: "ENOENT" });
    } finally {
      lookup.mockRestore();
      for (const key of [
        "DATABRICKS_CONFIG_PROFILE",
        "DATABRICKS_PROFILE",
        "DBX_TOOLS_CONFIG_DOTENV",
        "DBX_TOOLS_CONFIG_BUNDLE",
      ]) {
        if (saved[key] === undefined) delete process.env[key];
        else process.env[key] = saved[key];
      }
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("allows signed machine requests through the real proxy without persisting the bypass key", async () => {
    const directory = await mkdtemp(join(tmpdir(), "tunnel-jwt-proxy-"));
    const jwtSecretName = `JWT_KEY_${randomBytes(8).toString("hex")}`;
    const secret = randomBytes(32).toString("base64url");
    const lookup = spyOn(configUtils, "resolveValueAsync").mockResolvedValue(secret);
    const upstream = createServer((incoming, response) => {
      response.setHeader("content-type", "application/json");
      response.end(JSON.stringify(incoming.headers));
    });
    let upgradeHeaders: IncomingHttpHeaders | undefined;
    upstream.on("upgrade", (incoming, socket) => {
      upgradeHeaders = incoming.headers;
      socket.write(
        "HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\r\n",
      );
      socket.on("end", () => socket.end());
    });
    let gate: Awaited<ReturnType<typeof startGateApp>> | undefined;
    let stop: (() => Promise<void>) | undefined;
    try {
      await new Promise<void>((resolve) => upstream.listen(0, "127.0.0.1", resolve));
      const address = upstream.address();
      assert.ok(address && typeof address !== "string");
      gate = await startGateApp({
        jwtSecretName,
        sqlitePath: join(directory, "auth.sqlite"),
        publicDomain: "jwt.tunnels.example.com",
        sendCode: async () => undefined,
      });
      assert.deepEqual(lookup.mock.calls, [
        [jwtSecretName, { sources: "secret", secretScope: "jwt" }],
      ]);
      const publicPort = await getPort({ host: "127.0.0.1" });
      stop = await startProxy({
        gate,
        publicPort,
        publicDomain: "jwt.tunnels.example.com",
        appPort: address.port,
        gatePaths: ["/"],
        forwardHeaders: ["x-*"],
        bindHosts: ["127.0.0.1"],
      });
      const url = `http://127.0.0.1:${publicPort}/private`;
      const token = await new SignJWT({ exp: 4_102_444_800 })
        .setProtectedHeader({ alg: "HS256" })
        .sign(new TextEncoder().encode(secret));
      for (const authorization of [undefined, "Bearer invalid", `Basic ${token}`]) {
        const response = await fetch(url, {
          headers: authorization ? { authorization } : {},
        });
        assert.equal(response.status, 401);
        await response.text();
      }
      const response = await fetch(url, {
        headers: {
          authorization: `Bearer ${token}`,
          "x-forwarded-user": "spoofed",
          "x-forwarded-access-token": "spoofed",
          "x-forwarded-host": "attacker.example",
          "x-forwarded-proto": "http",
          "x-forwarded-port": "1234",
          "x-forwarded-for": "203.0.113.99",
        },
      });
      assert.equal(response.status, 200);
      const headers = await response.json();
      assert.ok(isRecord(headers));
      assert.equal(headers.authorization, undefined);
      assert.equal(headers["x-forwarded-user"], undefined);
      assert.equal(headers["x-forwarded-access-token"], undefined);
      assert.equal(headers["x-forwarded-host"], "jwt.tunnels.example.com");
      assert.equal(headers["x-forwarded-proto"], "https");
      assert.equal(headers["x-forwarded-port"], "443");
      assert.equal(headers["x-forwarded-for"], "127.0.0.1");
      const upgrade = (authorization: string): Promise<string> =>
        new Promise((resolve, reject) => {
          const socket = connect(publicPort, "127.0.0.1");
          let response = "";
          socket.on("error", reject);
          socket.on("data", (chunk: Buffer) => {
            response += chunk.toString();
            if (response.includes("\r\n\r\n")) socket.destroy();
          });
          socket.on("close", () => resolve(response));
          socket.write(
            `GET /ws HTTP/1.1\r\nHost: jwt.tunnels.example.com\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nAuthorization: ${authorization}\r\nX-Forwarded-Proto: http\r\nX-Forwarded-Host: attacker.example\r\nX-Forwarded-Access-Token: spoofed\r\n\r\n`,
          );
        });
      assert.equal(await upgrade("Bearer invalid"), "");
      assert.equal(Boolean(upgradeHeaders), false);
      assert.match(await upgrade(`Bearer ${token}`), /^HTTP\/1\.1 101/);
      assert.ok(upgradeHeaders);
      assert.equal(upgradeHeaders.authorization, undefined);
      assert.equal(upgradeHeaders["x-forwarded-host"], "jwt.tunnels.example.com");
      assert.equal(upgradeHeaders["x-forwarded-proto"], "https");
      assert.equal(upgradeHeaders["x-forwarded-port"], "443");
      assert.equal(upgradeHeaders["x-forwarded-access-token"], undefined);
      assert.equal(
        (await readFile(join(directory, "auth.sqlite.signing-key"), "utf8")).includes(secret),
        false,
      );
    } finally {
      lookup.mockRestore();
      await stop?.();
      await gate?.close();
      upstream.closeAllConnections();
      await new Promise<void>((resolve) => upstream.close(() => resolve()));
      await rm(directory, { recursive: true, force: true });
    }
  });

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

      // Restricting an existing route revokes unlisted sessions and suppresses new codes,
      // even when the shared allow list admits the entire email domain.
      const delivered: string[] = [];
      const restricted = await startGateApp({
        ...config,
        restrictTo: ["reviewer@example.com"],
        sendCode: async (email) => {
          delivered.push(email);
        },
      });
      try {
        assert.equal(
          await restricted.session(new Headers({ host: config.publicDomain, cookie })),
          undefined,
        );
        for (const email of ["user@example.com", "reviewer@example.com"]) {
          const response = await restricted.handler(
            jsonRequest("/email-otp/send-verification-otp", { email, type: "sign-in" }),
          );
          assert.equal(response.status, 200);
        }
        assert.deepEqual(delivered, ["reviewer@example.com"]);
      } finally {
        await restricted.close();
      }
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
