import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, it } from "node:test";
import { listenAddressSchema } from "@dbx-tools/shared-core";
import { Command } from "commander";
import { z } from "zod";
import {
  addArgs,
  addModuleArgs,
  explicitArgs,
  parseArgs,
  parseArgv,
  pickArgs,
  parseModuleArgv,
  serializeArgs,
} from "../src/args.ts";

const schema = z.object({
  port: z.coerce.number().default(3000).describe("Server listening port").meta({ short: "p" }),
  databaseUrl: z.string().url().describe("PostgreSQL database connection string"),
  debug: z.boolean().default(false).describe("Enable verbose debug logging"),
  tags: z.array(z.string()).default([]).describe("Repeatable tag values"),
  mode: z.enum(["json", "text"]).default("json").describe("Output format"),
});

const isolated = {
  scope: [] as const,
  sources: ["env", "dotenv"] as const,
};

describe("addArgs", () => {
  it("derives flags, environment names, choices, and defaults", () => {
    const help = addArgs(new Command("demo"), schema, isolated).helpInformation();
    assert.match(help, /--database-url <value>/);
    assert.match(help, /-p, --port <value>/);
    assert.match(help, /DATABASE_URL/);
    assert.match(help, /--no-debug/);
    assert.match(help, /choices: "json", "text"/);
    assert.match(help, /default: 3000/);
  });

  it("generates only unambiguous single-letter short flags", () => {
    const configured = z.object({
      alpha: z.string().describe("Alpha value"),
      beta: z.string().describe("Beta value"),
      buildMode: z.string().describe("Build mode"),
      custom: z.string().describe("Custom value").meta({ short: "x" }),
      disabled: z.string().describe("Disabled short value").meta({ short: false }),
    });
    const help = addArgs(new Command("demo"), configured, isolated).helpInformation();
    assert.match(help, /-a, --alpha <value>/);
    assert.doesNotMatch(help, /-b, --beta <value>/);
    assert.doesNotMatch(help, /-b, --build-mode <value>/);
    assert.match(help, /-x, --custom <value>/);
    assert.doesNotMatch(help, /-d, --disabled <value>/);
  });

  it("rejects explicit short-flag collisions", () => {
    const configured = z.object({
      first: z.string().describe("First").meta({ short: "x" }),
      second: z.string().describe("Second").meta({ short: "x" }),
    });
    assert.throws(() => addArgs(new Command("demo"), configured, isolated), /shared by/);
  });

  it("documents unscoped environment names while still applying a prefix", () => {
    const help = addArgs(new Command("demo"), schema).helpInformation();
    assert.match(help, /DATABASE_URL/);
    assert.doesNotMatch(help, /DBX_TOOLS_DATABASE_URL/);
    const prefixed = addArgs(new Command("demo"), schema, { prefix: "SERVICE" }).helpInformation();
    assert.match(prefixed, /SERVICE_DATABASE_URL/);
    assert.doesNotMatch(prefixed, /DBX_TOOLS_SERVICE_DATABASE_URL/);
  });

  it("binds multiple prefixed schemas to one command without short-flag collisions", async () => {
    const link = z.object({
      root: z.array(z.string()).default([]).describe("Package root"),
      cache: z.boolean().default(true).describe("Use package cache"),
    });
    const watch = z.object({
      include: z.array(z.string()).default([]).describe("Watch include"),
      pause: z.boolean().default(false).describe("Pause restarts"),
    });
    const command = addArgs(
      addArgs(new Command("demo"), link, { ...isolated, flagPrefix: "link" }),
      watch,
      { ...isolated, flagPrefix: "watch" },
    );
    const help = command.helpInformation();
    assert.match(help, /--link-root <value>/);
    assert.match(help, /--no-link-cache/);
    assert.match(help, /--watch-include <value>/);
    assert.match(help, /--no-watch-pause/);
    assert.doesNotMatch(help, /-[rcip], --(?:link|watch)-/);

    await command.parseAsync(
      [
        "--link-root",
        "one",
        "--link-root",
        "two",
        "--no-link-cache",
        "--watch-include",
        "packages",
        "--watch-pause",
      ],
      { from: "user" },
    );
    assert.deepEqual(parseArgs(command, link), {
      root: ["one", "two"],
      cache: false,
    });
    assert.deepEqual(parseArgs(command, watch), {
      include: ["packages"],
      pause: true,
    });
  });

  it("renders layered dotenv values as help defaults", () => {
    const cwd = mkdtempSync(join(tmpdir(), "cli-args-"));
    const previousPort = process.env.PORT;
    const previousDebug = process.env.DEBUG;
    const previousAppEnv = process.env.DBX_TOOLS_DATABRICKS_APP_ENV;
    delete process.env.PORT;
    delete process.env.DEBUG;
    process.env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
    try {
      writeFileSync(join(cwd, ".env"), "PORT=4123\nDEBUG=true\n");
      const help = addArgs(new Command("demo"), schema, { ...isolated, cwd }).helpInformation();
      assert.match(help, /default: 4123\b/);
      assert.match(help, /default: true/);
    } finally {
      restoreEnvironment("PORT", previousPort);
      restoreEnvironment("DEBUG", previousDebug);
      restoreEnvironment("DBX_TOOLS_DATABRICKS_APP_ENV", previousAppEnv);
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("uses metadata env overrides and supports env-only fields", async () => {
    const configured = z.object({
      profile: z
        .string()
        .optional()
        .describe("Databricks profile")
        .meta({ env: "DATABRICKS_CONFIG_PROFILE", helpDefault: false }),
      host: z
        .string()
        .optional()
        .describe("Databricks host")
        .meta({ env: "DATABRICKS_HOST", flag: false }),
    });
    const previousProfile = process.env.DATABRICKS_CONFIG_PROFILE;
    const previous = process.env.DATABRICKS_HOST;
    process.env.DATABRICKS_CONFIG_PROFILE = "SENSITIVE-PROFILE";
    process.env.DATABRICKS_HOST = "https://workspace.example.com";
    try {
      const command = addArgs(new Command("demo").exitOverride(), configured, {
        scope: [],
        sources: ["env"],
      });
      const help = command.helpInformation();
      assert.match(help, /DATABRICKS_CONFIG_PROFILE/);
      assert.doesNotMatch(help, /SENSITIVE-PROFILE/);
      assert.doesNotMatch(help, /--host/);
      await command.parseAsync([], { from: "user" });
      assert.deepEqual(parseArgs(command, configured), {
        profile: "SENSITIVE-PROFILE",
        host: "https://workspace.example.com",
      });
    } finally {
      if (previousProfile === undefined) delete process.env.DATABRICKS_CONFIG_PROFILE;
      else process.env.DATABRICKS_CONFIG_PROFILE = previousProfile;
      if (previous === undefined) delete process.env.DATABRICKS_HOST;
      else process.env.DATABRICKS_HOST = previous;
    }
  });

  it("scopes bare metadata environment keys exactly once", async () => {
    const configured = z.object({
      postgresRole: z.string().optional().meta({ env: "POSTGRES_ROLE" }),
    });
    const previousCanonical = process.env.DBX_TOOLS_POSTGRES_ROLE;
    const previousDoubled = process.env.DBX_TOOLS_DBX_TOOLS_POSTGRES_ROLE;
    process.env.DBX_TOOLS_POSTGRES_ROLE = "canonical";
    process.env.DBX_TOOLS_DBX_TOOLS_POSTGRES_ROLE = "doubled";
    try {
      const command = addArgs(new Command("demo"), configured, {
        sources: ["env"],
      });
      assert.match(command.helpInformation(), /POSTGRES_ROLE/);
      assert.doesNotMatch(command.helpInformation(), /DBX_TOOLS_POSTGRES_ROLE/);
      await command.parseAsync([], { from: "user" });
      assert.equal(parseArgs(command, configured).postgresRole, "canonical");
    } finally {
      restoreEnvironment("DBX_TOOLS_POSTGRES_ROLE", previousCanonical);
      restoreEnvironment("DBX_TOOLS_DBX_TOOLS_POSTGRES_ROLE", previousDoubled);
    }
  });

  it("defers fields with hidden help defaults until parsing", async () => {
    const configured = z.object({
      profile: z
        .string()
        .optional()
        .describe("Databricks profile")
        .meta({ env: "DATABRICKS_CONFIG_PROFILE", helpDefault: false }),
      host: z
        .string()
        .optional()
        .describe("Databricks host")
        .meta({ env: "DATABRICKS_HOST", flag: false, helpDefault: false }),
    });
    let reads = 0;
    const options = {
      scope: [] as const,
      sources: ["config"] as const,
      get data() {
        reads += 1;
        return {
          DATABRICKS_CONFIG_PROFILE: "DEFAULT",
          DATABRICKS_HOST: "https://workspace.example.com",
        };
      },
    };
    const helpCommand = addArgs(new Command("demo").exitOverride(), configured, options);
    helpCommand.configureOutput({ writeOut: () => undefined, writeErr: () => undefined });
    helpCommand.helpInformation();
    assert.equal(reads, 0);
    await assert.rejects(
      helpCommand.parseAsync(["--help"], { from: "user" }),
      (error: unknown) =>
        error instanceof Error && "code" in error && error.code === "commander.helpDisplayed",
    );
    assert.equal(reads, 0);
    const command = addArgs(new Command("demo"), configured, options);
    await command.parseAsync([], { from: "user" });
    assert.deepEqual(parseArgs(command, configured), {
      profile: "DEFAULT",
      host: "https://workspace.example.com",
    });
    assert.ok(reads > 0);
  });
});

function restoreEnvironment(name: string, value: string | undefined): void {
  if (value === undefined) delete process.env[name];
  else process.env[name] = value;
}

describe("parseArgs", () => {
  it("prefers flags over layered configuration and applies schema defaults", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "cli-args-"));
    try {
      writeFileSync(join(cwd, ".env"), "PORT=4123\nDATABASE_URL=postgres://env.example/db\n");
      const parsed = await parse(schema, { ...isolated, cwd }, [
        "--port",
        "8080",
        "--database-url",
        "postgres://cli.example/db",
        "--tags",
        "one",
      ]);
      assert.deepEqual(parsed, {
        port: 8080,
        databaseUrl: "postgres://cli.example/db",
        debug: false,
        tags: ["one"],
        mode: "json",
      });
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  });

  it("parses listener addresses from one value", async () => {
    const configured = z.object({
      listen: listenAddressSchema({ port: 4000 }),
    });
    assert.deepEqual(await parse(configured, isolated, ["--listen", ":4400"]), {
      listen: { scheme: "tcp", host: "localhost", port: 4400 },
    });
  });
});

describe("parseArgv", () => {
  it("parses standalone command options through the schema", () => {
    const configured = z.object({
      check: z.boolean().default(false).describe("Verify generated output").meta({ env: [] }),
    });
    assert.deepEqual(parseArgv(configured, ["--check"], isolated), { check: true });
  });
});

describe("module argv", () => {
  const moduleUrl = new URL("./release-options.ts", import.meta.url).href;
  const configured = z
    .object({
      check: z.boolean().default(false).describe("Verify generated output"),
    })
    .describe("Export release options");

  it("derives the command name and description from the module and schema", () => {
    const command = addModuleArgs(moduleUrl, configured, {
      environmentPrefix: "PROJEN",
      sources: ["env"],
    });
    assert.equal(command.name(), "release-options");
    assert.equal(command.description(), "Export release options");
    assert.match(command.helpInformation(), /PROJEN_RELEASE_OPTIONS_CHECK/);
  });

  it("parses module-scoped environment values", () => {
    const previous = process.env.PROJEN_RELEASE_OPTIONS_CHECK;
    const previousScoped = process.env.DBX_TOOLS_PROJEN_RELEASE_OPTIONS_CHECK;
    delete process.env.DBX_TOOLS_PROJEN_RELEASE_OPTIONS_CHECK;
    process.env.PROJEN_RELEASE_OPTIONS_CHECK = "true";
    try {
      assert.deepEqual(
        parseModuleArgv(moduleUrl, configured, [], {
          environmentPrefix: "PROJEN",
          sources: ["env"],
        }),
        { check: true },
      );
    } finally {
      restoreEnvironment("PROJEN_RELEASE_OPTIONS_CHECK", previous);
      restoreEnvironment("DBX_TOOLS_PROJEN_RELEASE_OPTIONS_CHECK", previousScoped);
    }
  });
});

describe("serializeArgs", () => {
  it("omits schema fields with disabled flags", () => {
    const configured = z.object({
      profile: z.string().default("DEFAULT"),
      host: z.string().default("workspace.example.com").meta({ flag: false }),
    });
    assert.deepEqual(serializeArgs(configured), ["--profile", "DEFAULT"]);
  });

  it("serializes scalars, booleans, arrays, and listener addresses", () => {
    assert.deepEqual(
      serializeArgs({
        listen: { scheme: "tcp", host: "localhost", port: 4400 },
        debug: true,
        managed: false,
        tags: ["one", "two"],
      }),
      [
        "--listen",
        "tcp://localhost:4400",
        "--debug",
        "--no-managed",
        "--tags",
        "one",
        "--tags",
        "two",
      ],
    );
  });

  it("serializes values with a long-flag prefix", () => {
    assert.deepEqual(
      serializeArgs(
        {
          cache: false,
          root: ["one", "two"],
        },
        { flagPrefix: "link" },
      ),
      ["--no-link-cache", "--link-root", "one", "--link-root", "two"],
    );
  });
});

async function parse<T extends z.ZodRawShape>(
  value: z.ZodObject<T>,
  options: Parameters<typeof addArgs>[2],
  argv: string[],
): Promise<z.output<z.ZodObject<T>>> {
  let parsed: z.output<z.ZodObject<T>> | undefined;
  const command = addArgs(new Command("demo").exitOverride(), value, options).action(
    (_options: unknown, action: Command) => {
      parsed = parseArgs(action, value);
    },
  );
  await command.parseAsync(argv, { from: "user" });
  assert.ok(parsed);
  return parsed;
}

describe("explicitArgs", () => {
  it("selects values by Commander source", () => {
    const configured = z.object({
      port: z.coerce.number().default(3000).describe("Port"),
      mode: z.enum(["json", "text"]).default("json").describe("Mode"),
    });
    const command = addArgs(new Command("demo"), configured, isolated);
    command.parse(["--port", "4000"], { from: "user" });
    assert.deepEqual(explicitArgs(command), { port: "4000" });
    const parsed = parseArgs(command, configured);
    assert.deepEqual(explicitArgs(command, parsed), { port: 4000 });
    assert.deepEqual(explicitArgs(command, parsed, ["default"]), { mode: "json" });
  });

  it("rejects invalid layered values instead of dropping them", () => {
    const configured = z.object({ debug: z.boolean().default(false).describe("Debug") });
    const previous = process.env.DEBUG;
    process.env.DEBUG = "sometimes";
    try {
      const command = addArgs(new Command("demo"), configured, isolated);
      command.parse([], { from: "user" });
      assert.throws(() => parseArgs(command, configured), /Invalid input|expected boolean/i);
    } finally {
      restoreEnvironment("DEBUG", previous);
    }
  });
});

describe("pickArgs", () => {
  it("keeps only runtime fields and leaves omitted defaults to their owner", () => {
    const schema = z.object({ port: z.number().default(4000), debug: z.boolean().optional() });
    assert.deepEqual(pickArgs({ debug: false, config: "local.json" }, schema), { debug: false });
  });
});
