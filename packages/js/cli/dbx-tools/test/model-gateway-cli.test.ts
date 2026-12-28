import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";

import type { CliServiceDefinition, CliServiceLifecycle } from "@dbx-tools/cli-service";
import { resolveModelGatewayCliOptions } from "@dbx-tools/shared-model-gateway";
import {
  buildProgram,
  modelGatewayServiceDefinition,
  type ModelGatewayCliDependencies,
} from "../src/model-gateway/cli.ts";
import { startModelGateway } from "../src/model-gateway/server.ts";

const DEFAULT_TOKEN_FILE = join(homedir(), ".dbx-tools", "model-gateway", "token");
const resolveToken = async () => "test-token";

describe("model gateway CLI", () => {
  it("constructs without starting the gateway", () => {
    let started = false;
    const program = buildProgram("dbx model-gateway", {
      async start() {
        started = true;
      },
    });

    const help = program.helpInformation();
    assert.match(help, /--listen <value>/);
    assert.match(help, /--profile <value>/);
    assert.match(help, /PROFILE/);
    assert.match(help, /--model <value>/);
    assert.match(help, /--model-tier <value>/);
    assert.match(help, /--smart-router <value>/);
    assert.match(help, /choices: "auto", "true", "false"/);
    assert.match(help, /--prefer-system-models/);
    assert.match(help, /--select-model-from <value>/);
    assert.match(help, /--body-limit <value>/);
    assert.match(help, /--rate-limit-fallback-model <value>/);
    assert.match(help, /--events/);
    assert.match(help, /BODY_LIMIT/);
    assert.match(help, /--allow-loopback/);
    assert.match(help, /--bearer-token-file <value>/);
    assert.doesNotMatch(help, /--bearer-token <value>/);
    assert.match(help, /token/);
    assert.match(help, /service/);
    assert.equal(started, false);
  });

  it("defines a tray-only service with a models URL item for loopback access", () => {
    const definition = modelGatewayServiceDefinition();

    assert.equal(definition.menu, undefined);
    assert.deepEqual(modelGatewayServiceDefinition({ allowLoopback: true }).menu, [
      {
        type: "url",
        label: "Models",
        url: "http://127.0.0.1:4000/v1/models",
      },
    ]);
    assert.equal(definition.packageName, "@dbx-tools/cli");
    assert.equal(definition.command?.binName, "dbx-model-gateway");
    assert.equal(definition.id, "dbx-tools.cli-model-gateway");
    assert.equal(definition.name, "dbx model gateway");
    assert.match(definition.version ?? "", /^\d+\.\d+\.\d+/);
    assert.equal(definition.command?.entrypoint, undefined);
    assert.equal(definition.command?.executable, undefined);
    assert.equal(definition.waitForAuth, "auto");
    assert.match(definition.authCommand?.entrypoint ?? "", /dbx-service-auth\.ts$/);
    assert.deepEqual(definition.authCommand?.arguments, ["--wait-for-auth", "auto"]);
    assert.deepEqual(definition.command?.environment, {
      NODE_ENV: "production",
    });
  });

  it("persists service port and profile options", async () => {
    let definition: CliServiceDefinition | undefined;
    const service: CliServiceLifecycle = {
      async install() {},
      async reinstall() {},
      async start() {},
      async stop() {},
      async restart() {},
      logPath() {
        return "/var/log/model-gateway.log";
      },
      async uninstall() {},
      async status() {
        return { installed: false, running: false };
      },
    };
    await buildProgram("dbx model-gateway", {
      async start() {},
      service: {
        create(value) {
          definition = value;
          return service;
        },
        write() {},
      },
    }).parseAsync(
      [
        "service",
        "install",
        "--no-start",
        "--wait-for-auth",
        "true",
        "--listen",
        ":4401",
        "--profile",
        "SERVICE-PROFILE",
        "--profile",
        "FALLBACK-PROFILE",
      ],
      { from: "user" },
    );

    assert.deepEqual(definition?.command?.arguments, [
      "--smart-router",
      "auto",
      "--smart-router-timeout-ms",
      "10000",
      "--smart-router-context-token-budget",
      "4096",
      "--smart-router-probe-ttl-ms",
      "300000",
      "--smart-router-probe-refresh-interval-ms",
      "3600000",
      "--smart-router-route-ttl-seconds",
      "21600",
      "--no-prefer-system-models",
      "--listen",
      "tcp://0.0.0.0:4401",
      "--no-allow-loopback",
      "--profile",
      "SERVICE-PROFILE",
      "--profile",
      "FALLBACK-PROFILE",
      "--no-events",
      "--body-limit",
      "100mb",
      "--bearer-token-file",
      DEFAULT_TOKEN_FILE,
    ]);
    assert.equal(definition?.waitForAuth, "true");
    assert.deepEqual(definition?.authCommand?.arguments, [
      "--wait-for-auth",
      "true",
      "--profile",
      "SERVICE-PROFILE",
      "--profile",
      "FALLBACK-PROFILE",
    ]);
    assert.equal(definition?.menu, undefined);

    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    await buildProgram("dbx-model-gateway", {
      resolveToken,
      async start(options) {
        calls.push(options);
      },
    }).parseAsync(definition?.command?.arguments ?? [], { from: "user" });
    assert.deepEqual(calls, [
      {
        smartRouter: "auto",
        smartRouterTimeoutMs: 10000,
        smartRouterContextTokenBudget: 4096,
        smartRouterProbeRefreshIntervalMs: 3600000,
        smartRouterProbeTtlMs: 300000,
        smartRouterRouteTtlSeconds: 21600,
        listen: { scheme: "tcp", host: "0.0.0.0", port: 4401 },
        allowLoopback: false,
        bearerToken: "test-token",
        profile: ["SERVICE-PROFILE", "FALLBACK-PROFILE"],
        bodyLimit: "100mb",
        preferSystemModels: false,
        events: false,
      },
    ]);
  });

  it("persists repeated model chains and event setting for service and foreground", async () => {
    const declarations = ["code:gpt-6.1,gpt6,gpt5.6", "quick:gpt6,gpt5.6"];
    const definition = modelGatewayServiceDefinition({
      rateLimitFallbackModel: declarations,
      events: true,
    });
    const args = definition.command?.arguments ?? [];
    assert.deepEqual(
      args.filter((arg) => arg === "--rate-limit-fallback-model"),
      ["--rate-limit-fallback-model", "--rate-limit-fallback-model"],
    );
    assert.ok(args.includes("--events"));
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    await buildProgram("dbx-model-gateway", {
      resolveToken,
      async start(options) {
        calls.push(options);
      },
    }).parseAsync(args, { from: "user" });
    assert.deepEqual(calls[0]?.rateLimitFallbackModel, declarations);
    assert.equal(calls[0]?.events, true);
  });

  it("persists events through the two-profile rate-limit service install command", async () => {
    let definition: CliServiceDefinition | undefined;
    const service: CliServiceLifecycle = {
      async install() {},
      async reinstall() {},
      async start() {},
      async stop() {},
      async restart() {},
      logPath() {
        return "/var/log/model-gateway.log";
      },
      async uninstall() {},
      async status() {
        return { installed: false, running: false };
      },
    };
    await buildProgram("dbx model-gateway", {
      async start() {},
      service: {
        create(value) {
          definition = value;
          return service;
        },
        write() {},
      },
    }).parseAsync(
      [
        "--listen",
        "4000",
        "--bearer-token-file",
        "/home/user/.dbx-tools/model-gateway/token",
        "--profile",
        "E2-DOGFOOD-DBX-TOOLS-MODEL-PROXY",
        "--profile",
        "FEVM-REGGIE-PIERCE-AWS",
        "--rate-limit-fallback-model",
        "gpt-code:gpt-6.1-sol,gpt-6-sol,gpt-5.6-sol",
        "--events",
        "service",
        "install",
        "--no-start",
      ],
      { from: "user" },
    );

    const arguments_ = definition?.command?.arguments ?? [];
    assert.ok(arguments_.includes("--events"));
    assert.deepEqual(
      arguments_.filter(
        (argument) =>
          argument === "E2-DOGFOOD-DBX-TOOLS-MODEL-PROXY" || argument === "FEVM-REGGIE-PIERCE-AWS",
      ),
      ["E2-DOGFOOD-DBX-TOOLS-MODEL-PROXY", "FEVM-REGGIE-PIERCE-AWS"],
    );
    assert.ok(arguments_.includes("gpt-code:gpt-6.1-sol,gpt-6-sol,gpt-5.6-sol"));
    assert.ok(arguments_.includes("/home/user/.dbx-tools/model-gateway/token"));
  });

  it("never serializes a bearer token into service arguments", () => {
    const definition = modelGatewayServiceDefinition({
      bearerToken: "secret",
      profile: "SERVICE-PROFILE",
    });

    const args = definition.command?.arguments ?? [];
    assert.doesNotMatch(args.join(" "), /secret/);
    assert.equal(args[args.indexOf("--bearer-token-file") + 1], DEFAULT_TOKEN_FILE);
  });

  it("persists an absolute bearer-token file path for services", () => {
    const definition = modelGatewayServiceDefinition({
      allowLoopback: false,
      bearerTokenFile: "model-gateway.token",
      profile: "SERVICE-PROFILE",
    });

    const args = definition.command?.arguments ?? [];
    assert.ok(args.includes("--no-allow-loopback"));
    const tokenFileIndex = args.indexOf("--bearer-token-file");
    assert.equal(args[tokenFileIndex + 1], join(process.cwd(), "model-gateway.token"));
  });

  it("starts the foreground gateway with typed options", async () => {
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    await buildProgram("dbx model-gateway", {
      resolveToken,
      async start(options) {
        calls.push(options);
      },
    }).parseAsync(
      ["--listen", "4410", "--profile", "MODEL-PROFILE", "--profile", "FALLBACK-PROFILE"],
      { from: "user" },
    );

    assert.deepEqual(calls, [
      {
        smartRouter: "auto",
        smartRouterTimeoutMs: 10000,
        smartRouterContextTokenBudget: 4096,
        smartRouterProbeRefreshIntervalMs: 3600000,
        smartRouterProbeTtlMs: 300000,
        smartRouterRouteTtlSeconds: 21600,
        listen: { scheme: "tcp", host: "0.0.0.0", port: 4410 },
        allowLoopback: false,
        bearerToken: "test-token",
        profile: ["MODEL-PROFILE", "FALLBACK-PROFILE"],
        bodyLimit: "100mb",
        preferSystemModels: false,
        events: false,
      },
    ]);
  });

  it("passes the system-model preference to the foreground gateway", async () => {
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    await buildProgram("dbx model-gateway", {
      resolveToken,
      async start(options) {
        calls.push(options);
      },
    }).parseAsync(["--prefer-system-models"], { from: "user" });

    assert.equal(calls[0]?.preferSystemModels, true);
  });

  it("selects from a JSON file without starting the server", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-smart-router-"));
    const path = join(directory, "request.json");
    await writeFile(path, JSON.stringify({ input: "Refactor the parser" }));
    let input: unknown;
    let started = false;
    try {
      await buildProgram("dbx model-gateway", {
        async start() {
          started = true;
        },
        async select(_options, value) {
          input = value;
          return { model: "databricks-gpt-test" };
        },
      }).parseAsync(["--select-model-from", path], { from: "user" });
    } finally {
      await rm(directory, { recursive: true, force: true });
    }

    assert.deepEqual(input, { input: "Refactor the parser" });
    assert.equal(started, false);
  });

  it("reads the hidden bearer token only from the environment", async () => {
    const previous = {
      token: process.env.DBX_TOOLS_MODEL_GATEWAY_BEARER_TOKEN,
      listen: process.env.LISTEN,
    };
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    process.env.DBX_TOOLS_MODEL_GATEWAY_BEARER_TOKEN = "environment-secret";
    process.env.LISTEN = "tcp://127.0.0.1:4312";
    try {
      await buildProgram("dbx model-gateway", {
        async start(options) {
          calls.push(options);
        },
      }).parseAsync([], { from: "user" });
    } finally {
      if (previous.token === undefined) delete process.env.DBX_TOOLS_MODEL_GATEWAY_BEARER_TOKEN;
      else process.env.DBX_TOOLS_MODEL_GATEWAY_BEARER_TOKEN = previous.token;
      if (previous.listen === undefined) delete process.env.LISTEN;
      else process.env.LISTEN = previous.listen;
    }

    assert.equal(calls[0]?.bearerToken, "environment-secret");
    assert.deepEqual(calls[0]?.listen, {
      scheme: "tcp",
      host: "127.0.0.1",
      port: 4312,
    });
  });

  it("allows public binds and rejects invalid ports", async () => {
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    const dependencies: ModelGatewayCliDependencies = {
      resolveToken,
      async start(options) {
        calls.push(options);
      },
    };
    await buildProgram("dbx model-gateway", dependencies).parseAsync(["--listen", "0.0.0.0:4000"], {
      from: "user",
    });
    assert.equal(resolveModelGatewayCliOptions(calls[0]).listen.host, "0.0.0.0");
    await assert.rejects(
      () =>
        buildProgram("dbx model-gateway", dependencies)
          .exitOverride()
          .parseAsync(["--listen", ":70000"], { from: "user" }),
      /65535/,
    );
  });

  it("creates and loads a bearer token file before starting", async () => {
    const directory = await mkdtemp(join(tmpdir(), "dbx-tools-model-gateway-cli-token-"));
    const path = join(directory, "nested", "token");
    const calls: Parameters<ModelGatewayCliDependencies["start"]>[0][] = [];
    try {
      await buildProgram("dbx model-gateway", {
        async start(options) {
          calls.push(options);
        },
      }).parseAsync(["--bearer-token-file", path], { from: "user" });

      const token = (await readFile(path, "utf8")).trim();
      assert.match(token, /^[A-Za-z0-9_-]{43}$/);
      assert.equal(calls[0]?.allowLoopback, false);
      assert.equal(calls[0]?.bearerToken, token);
      assert.equal("bearerTokenFile" in (calls[0] ?? {}), false);
      if (process.platform !== "win32") assert.equal((await stat(path)).mode & 0o777, 0o600);
    } finally {
      await rm(directory, { recursive: true, force: true });
    }
  });

  it("uses the persistent default token file for the gateway and token command", async () => {
    const sources: unknown[] = [];
    const output: string[] = [];
    const dependencies: ModelGatewayCliDependencies = {
      async start(options) {
        output.push(options?.bearerToken ?? "missing");
      },
      async resolveToken(source) {
        sources.push(source);
        return "saved-token";
      },
      writeToken: (token) => output.push(token),
    };
    await buildProgram("dbx model-gateway", dependencies).parseAsync([], { from: "user" });
    await buildProgram("dbx model-gateway", dependencies).parseAsync(["token"], { from: "user" });

    assert.deepEqual(sources, [
      { bearerTokenFile: DEFAULT_TOKEN_FILE },
      { bearerTokenFile: DEFAULT_TOKEN_FILE },
    ]);
    assert.deepEqual(output, ["saved-token", "saved-token"]);
  });

  it("refuses to start without a token unless loopback access is allowed", async () => {
    await assert.rejects(() => startModelGateway(), /bearer token is required/i);
  });
});
