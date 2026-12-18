/**
 * Flag -> environment -> default resolution for `dbx tunnel`.
 *
 * The point of these cases is that the CLI must not own a default, an env name, or
 * a coercion rule: every value is handed to `@dbx-tools/tunnel`'s own
 * `resolveAuthGateConfig`/`resolvePortrConfig`, which the in-process plugin path
 * also calls. So what is asserted here is the PRECEDENCE and the pass-through, not
 * the values themselves - a divergence between the two paths is the regression this
 * package could most easily introduce.
 *
 * `DBX_TOOLS_CONFIG_BUNDLE=false` on every case keeps `databricks bundle validate`
 * out of it: the repo has a real `databricks.yml`, and a test that reads it would
 * pass or fail based on the developer's workspace.
 */
import { spyOn } from "bun:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, it } from "node:test";
import { configUtils, projectUtils } from "@dbx-tools/core";
import { AuthGateConfigSchema, ResolvedAuthGateConfigSchema } from "@dbx-tools/tunnel";

import { buildProgram } from "../src/tunnel/cli.ts";
import {
  resolveTunnelOptions,
  ResolvedTunnelOptionsSchema,
  TunnelOptionsSchema,
} from "../src/tunnel/options.ts";
import { openTunnelStore, tunnelStoreConfig } from "../src/tunnel/store.ts";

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

describe("resolveTunnelOptions", () => {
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

  it("reuses the gate schemas for CLI parsing and resolved output", () => {
    const input = {
      allow: "example.com, ops@example.com",
      forwardHeaders: "x-trace-id,x-custom",
      gatePaths: "/api,/ws",
      passkeys: false,
      storage: "sqlite",
      sessionTtlSeconds: 120,
    };
    const gate = AuthGateConfigSchema.parse(input);
    const options = TunnelOptionsSchema.parse(input);
    assert.deepEqual(options, gate);
    assert.equal(
      TunnelOptionsSchema.shape.allow.unwrap(),
      AuthGateConfigSchema.shape.allow.unwrap(),
    );
    assert.equal(
      TunnelOptionsSchema.shape.storage.unwrap(),
      AuthGateConfigSchema.shape.storage.unwrap(),
    );
    const resolved = resolveTunnelOptions(options);
    assert.deepEqual(ResolvedAuthGateConfigSchema.parse(resolved.gate), resolved.gate);
    assert.deepEqual(ResolvedTunnelOptionsSchema.parse(resolved), resolved);
    assert.equal(AuthGateConfigSchema.safeParse({ allow: 123 }).success, false);
    assert.equal(TunnelOptionsSchema.safeParse({ allow: 123 }).success, false);
    assert.equal(TunnelOptionsSchema.safeParse({ storage: "other" }).success, false);
    assert.equal(
      ResolvedAuthGateConfigSchema.safeParse({ ...resolved.gate, sessionCutoffMs: -1 }).success,
      false,
    );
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

  it("defaults the public port to the Databricks Apps port contract", () => {
    assert.equal(resolveTunnelOptions({}).publicPort, 8000);
    process.env.DATABRICKS_APP_PORT = "9001";
    assert.equal(resolveTunnelOptions({}).publicPort, 9001);
    // A flag beats the platform variable, which is what makes a second tunnel on
    // one machine possible.
    assert.equal(
      resolveTunnelOptions(TunnelOptionsSchema.parse({ port: "9002" })).publicPort,
      9002,
    );
  });

  it("leaves appPort unset unless asked, so a free port is chosen at run time", () => {
    assert.equal(resolveTunnelOptions({}).appPort, undefined);
    process.env.TUNNEL_APP_PORT = "4100";
    assert.equal(resolveTunnelOptions({}).appPort, 4100);
    assert.equal(
      resolveTunnelOptions(TunnelOptionsSchema.parse({ appPort: "4200" })).appPort,
      4200,
    );
  });

  it("passes gate flags through unresolved, so the plugin applies its own defaults", () => {
    const resolved = resolveTunnelOptions({ sessionTtlSeconds: 120, codeTtlSeconds: 30 });
    // Coerced to a number for the plugin's `config` shape, not resolved here.
    assert.equal(resolved.gateConfig.sessionTtlSeconds, 120);
    assert.equal(resolved.gateConfig.codeTtlSeconds, 30);
    assert.equal(resolved.gate.sessionTtlSeconds, 120);
    // A value the CLI was not given is absent from gateConfig entirely, which is
    // what lets the plugin - the one owner of the default - fill it in.
    assert.equal(resolved.gateConfig.subject, undefined);
    assert.equal(resolved.gate.subject, "Your verification code");
    assert.equal(resolved.gateConfig.passkeys, undefined);
    assert.equal(resolved.gate.passkeys, true);
    assert.equal(resolved.gateConfig.passkeyNamePrefix, undefined);
    assert.equal(resolved.gate.passkeyNamePrefix, projectUtils.name());
  });

  it("resolves gate settings from the environment when no flag is given", () => {
    process.env.TUNNEL_AUTH_SUBJECT = "Env subject";
    process.env.TUNNEL_AUTH_PASSKEYS = "false";
    process.env.TUNNEL_AUTH_PASSKEY_NAME_PREFIX = "Environment App";
    process.env.TUNNEL_AUTH_SESSION_TTL = "60";
    const fromEnv = resolveTunnelOptions({});
    assert.equal(fromEnv.gate.subject, "Env subject");
    assert.equal(fromEnv.gate.passkeys, false);
    assert.equal(fromEnv.gate.passkeyNamePrefix, "Environment App");
    assert.equal(fromEnv.gate.sessionTtlSeconds, 60);
    // Flag wins over the environment.
    assert.equal(resolveTunnelOptions({ subject: "Flag subject" }).gate.subject, "Flag subject");
    assert.equal(resolveTunnelOptions({ passkeys: true }).gate.passkeys, true);
    assert.equal(
      resolveTunnelOptions({ passkeyNamePrefix: "Flag App" }).gate.passkeyNamePrefix,
      "Flag App",
    );
  });

  it("unions the allow-list across the flag and the environment", () => {
    process.env.TUNNEL_AUTH_ALLOW = "ops@example.com";
    const resolved = resolveTunnelOptions({ allow: ["databricks.com"] });
    // Deliberately a union, not an override: a deployment-wide allow-list and a
    // per-invocation `--allow` should both grant access.
    assert.deepEqual([...resolved.gate.allow].sort(), ["databricks.com", "ops@example.com"]);
  });

  it("resolves insecure and forward-headers through the same layering", () => {
    assert.equal(resolveTunnelOptions({}).gate.insecure, false);
    process.env.TUNNEL_INSECURE = "true";
    assert.equal(resolveTunnelOptions({}).gate.insecure, true);
    assert.equal(resolveTunnelOptions({ insecure: true }).gate.insecure, true);

    process.env.TUNNEL_FORWARD_HEADERS = "x-env-header";
    const headers = resolveTunnelOptions({ forwardHeaders: ["x-flag-header"] }).gate.forwardHeaders;
    assert.deepEqual([...headers].sort(), ["x-env-header", "x-flag-header"]);
  });

  it("yields no portr config without a token, and derives the subdomain from the domain", () => {
    // The most common silent failure: no token means no public URL, and `status`
    // exists so that shows up as `portr: undefined` instead of a hang.
    assert.equal(resolveTunnelOptions({ publicDomain: "demo.apps.example.com" }).portr, undefined);

    process.env.PORTR_TOKEN = "portr_test_token";
    const resolved = resolveTunnelOptions({ publicDomain: "demo.apps.example.com", port: 8123 });
    assert.deepEqual(resolved.portr, {
      subdomain: "demo",
      server: "apps.example.com",
      sshUrl: "apps.example.com:4444",
      token: "portr_test_token",
      port: 8123,
    });
    // portr forwards to the port the WRAPPER listens on, not the wrapped app's.
    assert.equal(resolved.portr?.port, resolved.publicPort);

    // An explicit subdomain overrides the one derived from the domain.
    const other = resolveTunnelOptions({
      publicDomain: "demo.apps.example.com",
      subdomain: "other",
    });
    assert.equal(other.portr?.subdomain, "other");
    assert.equal(other.gate.publicDomain, "other.apps.example.com");
    assert.deepEqual(other.gate.publicDomains, ["other.apps.example.com"]);
  });

  it("yields no portr config from a bare domain with no server to split off", () => {
    process.env.PORTR_TOKEN = "portr_test_token";
    assert.equal(resolveTunnelOptions({ publicDomain: "localhost" }).portr, undefined);
  });

  it("resolves standalone tunnel credentials and gate settings from a project .env", () => {
    const directory = mkdtempSync(join(tmpdir(), "dbx-tunnel-env-"));
    const cwd = process.cwd();
    try {
      writeFileSync(
        join(directory, ".env"),
        "TUNNEL_PUBLIC_DOMAIN=demo.apps.example.com\nPORTR_TOKEN=private-token\nTUNNEL_AUTH_ALLOW=ops@example.com\n",
      );
      process.chdir(directory);
      process.env.DBX_TOOLS_CONFIG_DOTENV = "true";
      const resolved = resolveTunnelOptions({ subdomain: "preview" });
      assert.equal(resolved.portr?.subdomain, "preview");
      assert.equal(resolved.gate.publicDomain, "preview.apps.example.com");
      assert.deepEqual(resolved.gate.allow, ["ops@example.com"]);
    } finally {
      process.chdir(cwd);
      rmSync(directory, { recursive: true, force: true });
    }
  });

  it("defaults to portr and resolves an FRP WSS tunnel without requiring a token", () => {
    assert.equal(resolveTunnelOptions({}).transport, "portr");
    const resolved = resolveTunnelOptions({
      transport: "frp",
      frpPublicDomain: "https://demo.example.com/path",
      port: 8123,
    });
    assert.equal(resolved.transport, "frp");
    assert.deepEqual(resolved.frp, {
      publicDomain: "demo.example.com",
      server: "demo.example.com",
      serverPort: 443,
      protocol: "wss",
      proxyName: "demo",
      path: "/demo",
      stripPrefix: true,
      port: 8123,
      targetPort: 8123,
    });
  });

  it("resolves separate FRP and Portr domains for combined mode", () => {
    process.env.PORTR_TOKEN = "portr_test_token";
    const resolved = resolveTunnelOptions({
      transport: "both",
      publicDomain: "demo.apps.example.com",
      frpPublicDomain: "demo.frp.example.com",
      frpServer: "control.example.com",
      frpServerPort: 7443,
      frpProtocol: "wss",
      frpToken: "frp_test_token",
      frpProxyName: "demo-frp",
    });
    assert.equal(resolved.portr?.subdomain, "demo");
    assert.deepEqual(resolved.frp, {
      publicDomain: "demo.frp.example.com",
      server: "control.example.com",
      serverPort: 7443,
      protocol: "wss",
      token: "frp_test_token",
      proxyName: "demo-frp",
      path: "/demo-frp",
      stripPrefix: true,
      port: 8000,
      targetPort: 8000,
    });
    assert.deepEqual(resolved.gate.publicDomains, [
      "demo.apps.example.com",
      "demo.frp.example.com",
    ]);
  });

  it("rejects an unknown tunnel transport", () => {
    assert.throws(
      () => resolveTunnelOptions({ transport: "unknown" as "portr" }),
      /expected one of/,
    );
  });

  it("passes the --bind interface list through, defaulting to empty (0.0.0.0)", () => {
    // Empty means the proxy applies its own 0.0.0.0 default; a list binds the
    // gate to exactly those interface IPs (loopback then reaches the upstream
    // ungated).
    assert.deepEqual(resolveTunnelOptions({}).bindHosts, []);
    assert.deepEqual(
      resolveTunnelOptions({ bindHosts: ["10.147.0.5", "192.168.1.20"] }).bindHosts,
      ["10.147.0.5", "192.168.1.20"],
    );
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
