/** Command wiring for `dbx tunnel`; the option and route behavior is tested with its owner. */
import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { configUtils } from "@dbx-tools/core";
import {
  openTunnelStore,
  ResolvedTunnelOptionsSchema,
  resolveTunnelOptions,
  TunnelOptionsSchema,
  tunnelStoreConfig,
} from "@dbx-tools/tunnel/standalone";

import { buildProgram } from "../src/tunnel/cli.ts";

const KEYS = [
  "DATABRICKS_CONFIG_PROFILE",
  "DATABRICKS_PROFILE",
  "DBX_TOOLS_CONFIG_BUNDLE",
  "DBX_TOOLS_CONFIG_DOTENV",
  "DATABRICKS_APP_PORT",
  "PORTR_TOKEN",
  "PORTR_SERVER",
  "FRP_SERVER",
  "FRP_SERVER_PORT",
  "FRP_PROTOCOL",
  "FRP_TOKEN",
  "FRP_PROXY_NAME",
  "TUNNEL_TOKEN",
  "TUNNEL_TRANSPORT",
  "TUNNEL_FRP_PUBLIC_DOMAIN",
  "TUNNEL_APP_PORT",
  "TUNNEL_PUBLIC_DOMAIN",
  "TUNNEL_AUTH_ALLOW",
  "TUNNEL_AUTH_PASSKEYS",
  "TUNNEL_AUTH_PASSKEY_NAME_PREFIX",
  "TUNNEL_AUTH_SUBJECT",
  "TUNNEL_AUTH_SESSION_TTL",
  "TUNNEL_INSECURE",
  "TUNNEL_FORWARD_HEADERS",
  "TUNNEL_JWT_SECRET_NAME",
  "DBX_TOOLS_TUNNEL_JWT_SECRET_NAME",
];

let saved: Record<string, string | undefined> = {};

beforeEach(() => {
  saved = Object.fromEntries(KEYS.map((key) => [key, process.env[key]]));
  for (const key of KEYS) delete process.env[key];
  // Read nothing off the developer's disk: no bundle, no `.env`.
  process.env.DBX_TOOLS_CONFIG_BUNDLE = "false";
  process.env.DBX_TOOLS_CONFIG_DOTENV = "false";
});

afterEach(() => {
  for (const [key, value] of Object.entries(saved)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

describe("dbx tunnel options", () => {
  it("leaves Host rewriting unset unless explicitly selected on the CLI", async () => {
    for (const rewriteUpstreamHost of [undefined, false, true]) {
      const program = buildProgram();
      const http = program.commands.find((command) => command.name() === "http");
      assert.ok(http);
      http.action(() => {
        assert.equal(http.getOptionValue("rewriteUpstreamHost"), rewriteUpstreamHost);
      });
      await program.parseAsync(
        [
          "http",
          "6767",
          ...(rewriteUpstreamHost === undefined
            ? []
            : [rewriteUpstreamHost ? "--rewrite-upstream-host" : "--no-rewrite-upstream-host"]),
        ],
        { from: "user" },
      );
    }
  });

  it("exposes the named JWT key on CLI hosting commands and preserves option precedence", () => {
    const program = buildProgram();
    for (const command of [
      program,
      ...program.commands.filter((command) =>
        ["run", "http", "serve", "status"].includes(command.name()),
      ),
    ]) {
      assert.ok(command.options.some((option) => option.long === "--jwt-secret-name"));
    }
    process.env.DBX_TOOLS_TUNNEL_JWT_SECRET_NAME = "ENV_MACHINE_KEY";
    assert.equal(resolveTunnelOptions({}).gate.jwtSecretName, "ENV_MACHINE_KEY");
    const resolved = resolveTunnelOptions(
      TunnelOptionsSchema.parse({ jwtSecretName: "EXPLICIT_MACHINE_KEY" }),
    );
    assert.equal(resolved.gateConfig.jwtSecretName, "EXPLICIT_MACHINE_KEY");
    assert.equal(resolved.gate.jwtSecretName, "EXPLICIT_MACHINE_KEY");
    assert.deepEqual(ResolvedTunnelOptionsSchema.parse(resolved), resolved);
  });

  it("preserves repeated list flags while using the shared gate schema", async () => {
    const program = buildProgram();
    const status = program.commands.find((command) => command.name() === "status");
    assert.ok(status);
    status.action(() => {
      assert.deepEqual(status.getOptionValue("allow"), ["example.com", "ops@example.com"]);
    });
    await program.parseAsync(["status", "--allow", "example.com", "--allow", "ops@example.com"], {
      from: "user",
    });
  });
});

describe("dbx tunnel status", () => {
  it("redacts JWT keys, permits absent keys, and rejects malformed keys", async () => {
    const secretName = `JWT_KEY_${randomBytes(8).toString("hex")}`;
    const secret = randomBytes(32).toString("base64url");
    const chunks: string[] = [];
    const originalWrite = process.stdout.write;
    const lookup = spyOn(configUtils, "resolveValueAsync").mockResolvedValue(secret);
    process.stdout.write = ((value: string) => {
      chunks.push(value);
      return true;
    }) as typeof process.stdout.write;
    try {
      await buildProgram().parseAsync(["status", "--jwt-secret-name", secretName], {
        from: "user",
      });
      const output = chunks.join("");
      assert.equal(JSON.parse(output).gate.jwtSecretName, secretName);
      assert.equal(output.includes(secret), false);
      lookup.mockResolvedValue(undefined);
      chunks.length = 0;
      await buildProgram().parseAsync(["status", "--jwt-secret-name", secretName], {
        from: "user",
      });
      assert.equal(JSON.parse(chunks.join("")).gate.jwtSecretName, secretName);
      lookup.mockResolvedValue("too-short");
      chunks.length = 0;
      await assert.rejects(
        buildProgram().parseAsync(["status", "--jwt-secret-name", secretName], { from: "user" }),
        /at least 32/,
      );
      assert.deepEqual(chunks, []);
    } finally {
      process.stdout.write = originalWrite;
      lookup.mockRestore();
    }
  });

  it("keeps a saved route restricted across edits, ambient grants and explicit defaults", async () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-tunnel-restrict-"));
    const database = join(directory, "private", "routes.sqlite");
    const store = await openTunnelStore(tunnelStoreConfig(database));
    const chunks: string[] = [];
    const originalWrite = process.stdout.write;
    try {
      await store.setSettings({ portrServer: "apps.example.com", authAllow: "example.com" });
      process.env.TUNNEL_AUTH_ALLOW = "other.example.com";
      process.env.DBX_TOOLS_TUNNEL_JWT_SECRET_NAME = "MACHINE_KEY";
      const register = ["register", "review", "8123", "--route-store", database];
      const reviewers = ["one@example.com", "two@example.com"];
      await buildProgram().parseAsync([...register, "--restrict-to", reviewers.join(",")], {
        from: "user",
      });
      await buildProgram().parseAsync(register, { from: "user" });
      assert.deepEqual((await store.route("review"))?.restrictTo, reviewers);
      process.stdout.write = ((chunk: string) => {
        chunks.push(chunk);
        return true;
      }) as typeof process.stdout.write;
      const args = [
        "status",
        "--route-store",
        database,
        "--subdomain",
        "review",
        "--allow",
        "example.com",
      ];
      await buildProgram().parseAsync(args, { from: "user" });
      const { gate } = JSON.parse(chunks.join(""));
      assert.deepEqual(gate.allow, reviewers);
      assert.equal(gate.jwtSecretName, undefined);
      await assert.rejects(
        buildProgram().parseAsync([...args, "--insecure"], { from: "user" }),
        /active gate/,
      );
      assert.throws(() => resolveTunnelOptions({ restrictTo: [] }), /at least one email/);
    } finally {
      process.stdout.write = originalWrite;
      await store.close();
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("loads a saved route and redacts the Portr token", async () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-tunnel-status-"));
    const database = join(directory, "private", "routes.sqlite");
    const store = await openTunnelStore(tunnelStoreConfig(database));
    await store.setSettings({ portrServer: "apps.example.com", authAllow: "example.com" });
    await store.put({ subdomain: "preview", appPort: 8123 });
    await store.close();
    process.env.PORTR_TOKEN = "fixture-secret";
    const chunks: string[] = [];
    const originalWrite = process.stdout.write;
    process.stdout.write = ((value: string) => {
      chunks.push(value);
      return true;
    }) as typeof process.stdout.write;
    try {
      await buildProgram().parseAsync(
        ["status", "--route-store", database, "--subdomain", "preview", "--port", "8912"],
        { from: "user" },
      );
    } finally {
      process.stdout.write = originalWrite;
      rmSync(directory, { recursive: true, force: true });
    }
    const output = chunks.join("");
    assert.ok(!output.includes("fixture-secret"));
    const resolved = JSON.parse(output);
    assert.equal(resolved.portr.subdomain, "preview");
    assert.equal(resolved.portr.tokenConfigured, true);
    assert.equal(resolved.appPort, 8123);
    assert.equal(resolved.gate.publicDomain, "preview.apps.example.com");
  });
  it("applies options following the status subcommand", async () => {
    const program = buildProgram();
    const status = program.commands.find((command) => command.name() === "status");
    assert.ok(status);
    status.action(() => {
      assert.equal(status.getOptionValueSource("subdomain"), "cli");
      assert.equal(status.getOptionValueSource("appPort"), "cli");
      assert.equal(status.getOptionValue("subdomain"), "my-app");
      assert.equal(status.getOptionValue("appPort"), "8123");
    });
    await program.parseAsync(["status", "--subdomain", "my-app", "--app-port", "8123"], {
      from: "user",
    });
  });
});
