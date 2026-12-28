/** Coverage for the unified development command execution pipeline. */
import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";
import { buildProgram } from "../src/command.ts";
import { DEV_LINK_OPTIONS_ENV } from "../src/link/options.ts";

const originalNodeEnv = process.env.NODE_ENV;
const originalLink = process.env.DBX_TOOLS_DEV_LINK;
const originalWatch = process.env.DBX_TOOLS_DEV_WATCH;

afterEach(() => {
  restoreEnvironment("NODE_ENV", originalNodeEnv);
  restoreEnvironment("DBX_TOOLS_DEV_LINK", originalLink);
  restoreEnvironment("DBX_TOOLS_DEV_WATCH", originalWatch);
  process.exitCode = undefined;
});

function restoreEnvironment(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("unified development command", () => {
  it("shows help when no command is supplied", async () => {
    const output: string[] = [];
    const program = buildProgram("dbx dev").configureOutput({
      writeOut: (value) => output.push(value),
    });
    await program.parseAsync([], { from: "user" });
    assert.match(output.join(""), /--link/);
    assert.match(output.join(""), /--watch/);
    assert.match(output.join(""), /Commands:\s+packages/);
  });

  it("runs an unchanged command when linking and watching are disabled", async () => {
    const launches: unknown[] = [];
    await buildProgram("dbx dev", {
      runCommand: async (command, args, options) => {
        launches.push({ command, args, options });
        return 0;
      },
    }).parseAsync(["--", "node", "--inspect", "server.js"], { from: "user" });
    assert.equal(launches.length, 1);
    assert.deepEqual(
      (launches[0] as { command: string; args: readonly string[] }).args,
      ["--inspect", "server.js"],
    );
    assert.equal((launches[0] as { command: string }).command, "node");
  });

  it("preloads exact mappings into a backend Bun command", async () => {
    process.env.NODE_ENV = "development";
    let launched:
      | {
          readonly command: string;
          readonly args: readonly string[];
          readonly env: NodeJS.ProcessEnv;
        }
      | undefined;
    await buildProgram("dbx dev", {
      bunExecutable: () => "/runtime/bun",
      resolvePreload: () => "/installed/dev/register.js",
      runCommand: async (command, args, options) => {
        launched = { command, args, env: options.env };
        return 0;
      },
    }).parseAsync(
      [
        "--link",
        "--no-link-cache",
        "--link-root",
        "/projects/dbx-tools",
        "--link-root",
        "/projects/dbx-slides",
        "--",
        "bun",
        "--cwd",
        "packages/server",
        "src/server.ts",
      ],
      { from: "user" },
    );
    assert.deepEqual(launched?.command, "/runtime/bun");
    assert.deepEqual(launched?.args, [
      "--preload",
      "/installed/dev/register.js",
      "--cwd",
      "packages/server",
      "src/server.ts",
    ]);
    const serialized = JSON.parse(launched?.env[DEV_LINK_OPTIONS_ENV] ?? "{}") as {
      link?: boolean;
      root?: string[];
      cache?: boolean;
    };
    assert.equal(serialized.link, true);
    assert.equal(serialized.cache, false);
    assert.deepEqual(serialized.root, ["/projects/dbx-tools", "/projects/dbx-slides"]);
  });

  it("inserts the preload after a literal Bun run subcommand", async () => {
    process.env.NODE_ENV = "development";
    let args: readonly string[] = [];
    await buildProgram("dbx dev", {
      bunExecutable: () => "/runtime/bun",
      resolvePreload: () => "/installed/dev/register.js",
      runCommand: async (_command, childArgs) => {
        args = childArgs;
        return 0;
      },
    }).parseAsync(["--link", "--", "bun", "run", "server.ts"], { from: "user" });
    assert.deepEqual(args, ["run", "--preload", "/installed/dev/register.js", "server.ts"]);
  });

  it("passes the transformed command to the watcher", async () => {
    process.env.NODE_ENV = "development";
    let watched:
      | {
          readonly command: readonly string[];
          readonly service: readonly string[];
          readonly env?: NodeJS.ProcessEnv;
        }
      | undefined;
    await buildProgram("dbx dev", {
      bunExecutable: () => "/runtime/bun",
      resolvePreload: () => "/installed/dev/register.js",
      runWatch: async (options) => {
        watched = options;
      },
    }).parseAsync(
      [
        "--link",
        "--watch",
        "--watch-service",
        "./services.ts",
        "--",
        "bun",
        "server.ts",
      ],
      { from: "user" },
    );
    assert.deepEqual(watched?.command, [
      "/runtime/bun",
      "--preload",
      "/installed/dev/register.js",
      "server.ts",
    ]);
    assert.deepEqual(watched?.service, ["./services.ts"]);
    assert.equal(
      JSON.parse(watched?.env?.[DEV_LINK_OPTIONS_ENV] ?? "{}").link,
      true,
    );
  });

  it("lets explicit negative activation flags override environment values", async () => {
    process.env.DBX_TOOLS_DEV_LINK = "true";
    process.env.DBX_TOOLS_DEV_WATCH = "true";
    let launched = false;
    let watched = false;
    await buildProgram("dbx dev", {
      runCommand: async () => {
        launched = true;
        return 0;
      },
      runWatch: async () => {
        watched = true;
      },
    }).parseAsync(["--no-link", "--no-watch", "--", "node", "server.js"], { from: "user" });
    assert.equal(launched, true);
    assert.equal(watched, false);
  });

  it("rejects linking outside development mode and rejects non-Bun commands", async () => {
    delete process.env.NODE_ENV;
    await assert.rejects(
      buildProgram("dbx dev").parseAsync(["--link", "--", "bun", "server.ts"], {
        from: "user",
      }),
      /requires NODE_ENV=development/,
    );
    process.env.NODE_ENV = "development";
    await assert.rejects(
      buildProgram("dbx dev").parseAsync(["--link", "--", "node", "server.js"], {
        from: "user",
      }),
      /requires a Bun command/,
    );
  });
});
