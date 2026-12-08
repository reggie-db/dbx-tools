import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Command } from "commander";
import { z } from "zod";

import {
  buildConfiguredServiceCommand,
  buildServiceCommand,
  type CliServiceCliDependencies,
} from "../index.ts";
import type { CliServiceLifecycle } from "../src/service.ts";

interface ExecutedCommand {
  readonly command: string;
  readonly arguments: readonly string[];
}

function testDependencies(
  calls: string[],
  output: string[],
  executed: ExecutedCommand[],
): CliServiceCliDependencies {
  const service: CliServiceLifecycle = {
    async install(options) {
      calls.push(
        `install:${String(options?.start)}:${options?.pythonProject ?? ""}:${String(options?.offline)}:${options?.waitForAuth ?? ""}`,
      );
    },
    async reinstall(options) {
      calls.push(`reinstall:${JSON.stringify(options)}`);
    },
    async start() {
      calls.push("start");
    },
    async stop() {
      calls.push("stop");
    },
    async restart() {
      calls.push("restart");
    },
    logPath() {
      calls.push("logs");
      return "/var/log/example-gateway.log";
    },
    async uninstall() {
      calls.push("uninstall");
    },
    async status() {
      calls.push("status");
      return { installed: true, running: false };
    },
  };
  return {
    create: () => service,
    write: (value) => output.push(value),
    execute: async (command, arguments_) => {
      executed.push({ command, arguments: arguments_ });
    },
  };
}

function program(
  calls: string[],
  output: string[],
  executed: ExecutedCommand[] = [],
): ReturnType<typeof buildServiceCommand> {
  return buildServiceCommand(
    {
      id: "com.example.gateway",
      name: "Example Gateway",
      packageName: "@example/gateway",
      version: "1.2.3",
      icon: "/icon.png",
    },
    testDependencies(calls, output, executed),
  );
}

describe("CLI service command", () => {
  it("provides the complete lifecycle command group", () => {
    const help = program([], []).helpInformation();

    for (const command of [
      "install",
      "reinstall",
      "start",
      "stop",
      "restart",
      "status",
      "logs",
      "uninstall",
    ]) {
      assert.match(help, new RegExp(command));
    }
  });

  it("forwards install and lifecycle actions", async () => {
    const calls: string[] = [];
    const output: string[] = [];

    await program(calls, output).parseAsync(["install", "--no-start"], { from: "user" });
    await program(calls, output).parseAsync(["start"], { from: "user" });
    await program(calls, output).parseAsync(["stop"], { from: "user" });
    await program(calls, output).parseAsync(["restart"], { from: "user" });
    await program(calls, output).parseAsync(["uninstall"], { from: "user" });

    assert.deepEqual(calls, ["install:false::false:auto", "start", "stop", "restart", "uninstall"]);
  });

  it("forwards a local Python project installation", async () => {
    const calls: string[] = [];

    await program(calls, []).parseAsync(
      ["install", "--python-project", "packages/py/graphiti", "--offline"],
      { from: "user" },
    );

    assert.deepEqual(calls, ["install:true:packages/py/graphiti:true:auto"]);
  });

  it("forwards the authentication readiness mode", async () => {
    const calls: string[] = [];

    await program(calls, []).parseAsync(["install", "--wait-for-auth", "false"], {
      from: "user",
    });

    assert.deepEqual(calls, ["install:true::false:false"]);
  });

  it("reinstalls without replacing saved options with CLI defaults", async () => {
    const calls: string[] = [];

    await program(calls, []).parseAsync(["reinstall"], { from: "user" });

    assert.deepEqual(calls, ["reinstall:{}"]);
  });

  it("forwards only explicit reinstall overrides including negated booleans", async () => {
    const calls: string[] = [];

    await program(calls, []).parseAsync(
      ["reinstall", "--no-start", "--no-offline", "--python-project", "/local/python"],
      { from: "user" },
    );

    assert.deepEqual(calls, [
      'reinstall:{"start":false,"pythonProject":"/local/python","offline":false}',
    ]);
  });

  it("binds owning options to service installation", async () => {
    const calls: string[] = [];
    let configuredPort: number | undefined;
    const schema = z.object({
      port: z.coerce.number().default(4400).describe("Service port."),
    });
    const command = buildConfiguredServiceCommand(
      {
        id: "com.example.gateway",
        name: "Example Gateway",
        packageName: "@example/gateway",
        icon: "/icon.png",
      },
      schema,
      (options) => {
        configuredPort = options.port;
        return {
          id: "com.example.gateway",
          name: "Example Gateway",
          packageName: "@example/gateway",
          version: "1.2.3",
          icon: "/icon.png",
        };
      },
      testDependencies(calls, [], []),
    );

    await command.parseAsync(["install", "--no-start", "--port", "5500"], { from: "user" });

    assert.equal(configuredPort, 5500);
    assert.deepEqual(calls, ["install:false::false:auto"]);
  });

  it("reinstalls without parsing required consuming options or running the definition factory", async () => {
    const calls: string[] = [];
    const command = buildConfiguredServiceCommand(
      {
        id: "com.example.gateway",
        name: "Example Gateway",
        packageName: "@example/gateway",
        icon: "/icon.png",
      },
      z.object({ endpoint: z.string().min(1).describe("Required service endpoint.") }),
      () => {
        assert.fail("reinstall must not resolve fresh install configuration");
      },
      testDependencies(calls, [], []),
    );

    await command.parseAsync(["reinstall"], { from: "user" });

    assert.deepEqual(calls, ["reinstall:{}"]);
  });

  it("rejects parent runtime flags instead of silently discarding them", async () => {
    const calls: string[] = [];
    const parent = new Command("example").option("--listen <address>");
    parent.addCommand(program(calls, []));

    await assert.rejects(
      () => parent.parseAsync(["service", "reinstall", "--listen", ":5500"], { from: "user" }),
      /use service install to change --listen/,
    );

    assert.deepEqual(calls, []);
  });

  it("rejects authentication mode changes during reinstall", async () => {
    const command = program([], []);
    command.commands
      .find((child) => child.name() === "reinstall")!
      .exitOverride()
      .configureOutput({ writeErr() {} });
    await assert.rejects(
      () => command.parseAsync(["reinstall", "--wait-for-auth", "true"], { from: "user" }),
      /unknown option/,
    );
  });

  it("rejects configured identities that cannot be found by lifecycle commands", async () => {
    const calls: string[] = [];
    const command = buildServiceCommand(
      {
        definition: {
          id: "com.example.gateway",
          name: "Example Gateway",
          packageName: "@example/gateway",
          icon: "/icon.png",
        },
        configure: () => ({
          id: "different-service",
          name: "Example Gateway",
          packageName: "@example/gateway",
          icon: "/icon.png",
        }),
      },
      testDependencies(calls, [], []),
    );

    await assert.rejects(
      () => command.parseAsync(["install"], { from: "user" }),
      /must match its stable definition/,
    );
    assert.deepEqual(calls, []);
  });

  it("writes structured status output", async () => {
    const calls: string[] = [];
    const output: string[] = [];

    await program(calls, output).parseAsync(["status"], { from: "user" });

    assert.deepEqual(calls, ["status"]);
    assert.deepEqual(output, ['{\n  "installed": true,\n  "running": false\n}\n']);
  });

  it("prints the service log path", async () => {
    const calls: string[] = [];
    const output: string[] = [];

    await program(calls, output).parseAsync(["logs"], { from: "user" });

    assert.deepEqual(calls, ["logs"]);
    assert.deepEqual(output, ["/var/log/example-gateway.log\n"]);
  });

  it("appends the service log path to supplied command arguments", async () => {
    const calls: string[] = [];
    const output: string[] = [];
    const executed: ExecutedCommand[] = [];

    await program(calls, output, executed).parseAsync(["logs", "--", "cat"], {
      from: "user",
    });
    await program(calls, output, executed).parseAsync(["logs", "--", "tail", "-f"], {
      from: "user",
    });

    assert.deepEqual(calls, ["logs", "logs"]);
    assert.deepEqual(output, []);
    assert.deepEqual(executed, [
      {
        command: "cat",
        arguments: ["/var/log/example-gateway.log"],
      },
      {
        command: "tail",
        arguments: ["-f", "/var/log/example-gateway.log"],
      },
    ]);
  });
});
