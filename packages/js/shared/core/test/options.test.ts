import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { z } from "zod";
import {
  DatabricksEnvironmentNamesSchema,
  DatabricksOptionsSchema,
  DatabricksProfileListSchema,
  LakebaseOptionsSchema,
  PostgresConfigOptionsSchema,
  PostgresEnvironmentNamesSchema,
  PostgresOptionsSchema,
  databricksEnvironmentNames,
  formatListenAddress,
  listenClientUrl,
  listenAddressSchema,
  coerceOptionValue,
  environmentKeys,
  isOptionValuePresent,
  normalizedUrlSchema,
  optionFields,
  parseOpts,
  optionalTrimmedText,
  positiveIntSchema,
  positiveNumberSchema,
  postgresEnvironmentNames,
  serializeOptsEnvironment,
  tcpPortOrZeroSchema,
  tcpPortSchema,
} from "../src/options.ts";

describe("shared option schemas", () => {
  it("supports Databricks environment subsets", () => {
    const authEnvironment = DatabricksEnvironmentNamesSchema.pick({
      profile: true,
      host: true,
    }).parse({});
    assert.deepEqual(authEnvironment, {
      profile: "DATABRICKS_CONFIG_PROFILE",
      host: "DATABRICKS_HOST",
    });
    assert.equal(databricksEnvironmentNames.lakebaseEndpoint, "LAKEBASE_ENDPOINT");
  });

  it("owns the shared PostgreSQL role option and environment", () => {
    assert.deepEqual(PostgresEnvironmentNamesSchema.parse({}), {
      postgresRole: "DBX_TOOLS_POSTGRES_ROLE",
    });
    assert.equal(postgresEnvironmentNames.postgresRole, "DBX_TOOLS_POSTGRES_ROLE");
    assert.equal(PostgresConfigOptionsSchema.shape.postgresRole.meta()?.env, "POSTGRES_ROLE");
    assert.deepEqual(
      parseOpts(PostgresOptionsSchema, null, {
        DBX_TOOLS_POSTGRES_ROLE: "  app-owner@example.com  ",
      }),
      { postgresRole: "app-owner@example.com" },
    );
    assert.throws(() => PostgresOptionsSchema.parse({ postgresRole: "invalid role" }));
  });

  it("validates TCP ports with and without the zero sentinel", () => {
    assert.equal(tcpPortSchema.parse("443"), 443);
    assert.equal(tcpPortOrZeroSchema.parse("0"), 0);
    assert.throws(() => tcpPortSchema.parse(0));
    assert.throws(() => tcpPortOrZeroSchema.parse(65_536));
  });

  it("parses and formats listener addresses", () => {
    const schema = listenAddressSchema({ port: 4000, loopback: true });
    assert.deepEqual(schema.parse(4444), { scheme: "tcp", host: "localhost", port: 4444 });
    assert.deepEqual(schema.parse(":4444"), {
      scheme: "tcp",
      host: "localhost",
      port: 4444,
    });
    assert.deepEqual(schema.parse("tcp://LOCALHOST:4444"), {
      scheme: "tcp",
      host: "localhost",
      port: 4444,
    });
    assert.equal(
      formatListenAddress({ scheme: "tcp", host: "::1", port: 4444 }),
      "tcp://[::1]:4444",
    );
    assert.throws(() => schema.parse("0.0.0.0:4444"), /loopback/);
  });

  it("builds reachable local client URLs", () => {
    for (const [host, expected] of [
      ["0.0.0.0", "127.0.0.1"],
      ["::", "[::1]"],
      ["localhost", "localhost"],
    ] as const) {
      assert.equal(listenClientUrl({ scheme: "tcp", host, port: 4000 }), `http://${expected}:4000`);
    }
    assert.equal(
      listenClientUrl({ scheme: "unix", path: "/tmp/gateway.sock" }),
      "unix:///tmp/gateway.sock",
    );
  });

  it("parses Unix listeners and allows overriding the default scheme", () => {
    const schema = listenAddressSchema({
      port: 6379,
      scheme: "unix",
      schemes: ["tcp", "unix"],
      withDefault: false,
    });
    assert.deepEqual(schema.parse("/tmp/database.sock"), {
      scheme: "unix",
      path: "/tmp/database.sock",
    });
    assert.deepEqual(schema.parse("unix:///tmp/database.sock"), {
      scheme: "unix",
      path: "/tmp/database.sock",
    });
    assert.deepEqual(schema.parse("tcp://127.0.0.1:6379"), {
      scheme: "tcp",
      host: "127.0.0.1",
      port: 6379,
    });
  });

  it("normalizes URL and bare-host inputs", () => {
    assert.equal(normalizedUrlSchema.parse("example.com"), "https://example.com");
  });

  it("normalizes one or many profiles with the single-profile option policy", () => {
    assert.equal(DatabricksProfileListSchema.parse(undefined), undefined);
    assert.deepEqual(DatabricksProfileListSchema.parse(" ONE "), ["ONE"]);
    assert.deepEqual(DatabricksProfileListSchema.parse(["ONE", " TWO "]), ["ONE", "TWO"]);
    for (const invalid of [[], "", [" "], [1]]) {
      assert.throws(() => DatabricksProfileListSchema.parse(invalid));
    }

    const description = "Profiles for one command.";
    const [single] = optionFields(DatabricksOptionsSchema.pick({ profile: true }));
    const [list] = optionFields(
      z.object({ profile: DatabricksProfileListSchema.describe(description) }),
    );
    assert.ok(single && list);
    assert.equal(list.description, description);
    assert.equal(list.type, "array");
    assert.deepEqual(
      [list.env, list.flag, list.helpDefault],
      [single.env, single.flag, single.helpDefault],
    );
  });

  it("parses nullable flag maps over environment maps", () => {
    const schema = DatabricksOptionsSchema.pick({ profile: true, host: true });
    assert.deepEqual(
      parseOpts(
        schema,
        { "--profile": "cli-profile", host: null },
        {
          DATABRICKS_CONFIG_PROFILE: "env-profile",
          DATABRICKS_HOST: "workspace.example.com",
        },
      ),
      {
        profile: "cli-profile",
        host: "https://workspace.example.com",
      },
    );
    assert.deepEqual(parseOpts(schema, null, { DATABRICKS_CONFIG_PROFILE: "env-profile" }), {
      profile: "env-profile",
    });
    assert.deepEqual(
      parseOpts(LakebaseOptionsSchema, null, {
        LAKEBASE_ENDPOINT: "projects/example",
      }),
      { lakebaseEndpoint: "projects/example" },
    );
  });

  it("serializes typed options into process environment strings", () => {
    const schema = z.object({
      port: z.number().meta({ env: "PORT" }),
      enabled: z.boolean().meta({ env: "ENABLED" }),
      values: z.array(z.string()).meta({ env: "VALUES" }),
    });

    assert.deepEqual(
      serializeOptsEnvironment(schema, {
        port: 8000,
        enabled: true,
        values: ["one", "two"],
      }),
      {
        PORT: "8000",
        ENABLED: "true",
        VALUES: "one,two",
      },
    );
  });

  it("treats whitespace-only environment values as absent", () => {
    assert.deepEqual(
      parseOpts(DatabricksOptionsSchema.pick({ profile: true }), null, {
        DATABRICKS_CONFIG_PROFILE: "   ",
      }),
      {},
    );
    assert.equal(isOptionValuePresent(" "), false);
    assert.equal(isOptionValuePresent([" ", ""]), false);
    assert.equal(isOptionValuePresent(0), true);
  });

  it("coerces numeric environment text for plain number fields", () => {
    const schema = z.object({ limit: z.number().int().positive().optional() });
    assert.deepEqual(parseOpts(schema, null, { LIMIT: " 20 " }), { limit: 20 });
    assert.throws(() => parseOpts(schema, null, { LIMIT: "many" }));
  });

  it("describes fields with derived or declared environment names", () => {
    const schema = z.object({
      maxSources: z.number().default(8).describe("Maximum sources."),
      token: z
        .string()
        .optional()
        .meta({ env: ["TOKEN", "LEGACY_TOKEN"], flag: false }),
      mode: z.enum(["a", "b"]).default("a"),
      allow: z.array(z.string()).optional().meta({ merge: "union" }),
      size: z.string().transform((value) => value.length),
    });
    const fields = Object.fromEntries(optionFields(schema).map((field) => [field.key, field]));
    assert.deepEqual(fields.maxSources?.env, ["maxSources", "MAXSOURCES", "MAX_SOURCES"]);
    assert.equal(fields.maxSources?.envName, "MAX_SOURCES");
    assert.equal(fields.maxSources?.default, 8);
    assert.equal(fields.maxSources?.description, "Maximum sources.");
    assert.equal(fields.maxSources?.explicitEnv, false);
    assert.deepEqual(fields.token?.env, ["TOKEN", "LEGACY_TOKEN"]);
    assert.equal(fields.token?.envName, "TOKEN");
    assert.equal(fields.token?.flag, false);
    assert.deepEqual(fields.mode?.choices, ["a", "b"]);
    assert.equal(fields.allow?.merge, "union");
    assert.equal(fields.mode?.merge, "first");
    assert.equal(fields.size?.type, "string");
    assert.equal(optionFields(schema), optionFields(schema));
    const listen = optionFields(
      z.object({ listen: listenAddressSchema({ host: "127.0.0.1", port: 8787 }) }),
    )[0];
    assert.deepEqual(listen?.default, { scheme: "tcp", host: "127.0.0.1", port: 8787 });
  });

  it("derives one environment-name engine for parsing and serialization", () => {
    assert.deepEqual(environmentKeys("startupTimeoutMs"), [
      "startupTimeoutMs",
      "STARTUPTIMEOUTMS",
      "STARTUP_TIMEOUT_MS",
    ]);
    assert.deepEqual(environmentKeys("PORT"), ["PORT"]);
    const schema = z.object({ startupTimeoutMs: z.number() });
    assert.deepEqual(serializeOptsEnvironment(schema, { startupTimeoutMs: 5 }), {
      STARTUP_TIMEOUT_MS: "5",
    });
    assert.deepEqual(parseOpts(schema, null, { STARTUP_TIMEOUT_MS: "5" }), {
      startupTimeoutMs: 5,
    });
  });

  it("coerces configuration text by field type", () => {
    assert.equal(coerceOptionValue({ type: "boolean" }, "yes"), true);
    assert.equal(coerceOptionValue({ type: "boolean" }, "maybe"), "maybe");
    assert.equal(coerceOptionValue({ type: "integer" }, "1,000"), 1000);
    assert.deepEqual(coerceOptionValue({ type: "array" }, "a, b c"), ["a", "b", "c"]);
    assert.deepEqual(coerceOptionValue({ type: "object" }, '{"a":1}'), { a: 1 });
    assert.equal(coerceOptionValue({ type: "object" }, "{"), "{");
    assert.equal(coerceOptionValue({ type: "string" }, " text "), " text ");
  });

  it("exports shared field schemas", () => {
    assert.equal(positiveIntSchema.parse("3"), 3);
    assert.throws(() => positiveIntSchema.parse("1.5"));
    assert.equal(positiveNumberSchema.parse("0.5"), 0.5);
    assert.throws(() => positiveNumberSchema.parse(0));
    assert.equal(optionalTrimmedText("Name.").parse("  a "), "a");
    assert.equal(optionalTrimmedText("Name.").parse(undefined), undefined);
    assert.equal(LakebaseOptionsSchema.shape.lakebaseEndpoint.meta()?.env, "LAKEBASE_ENDPOINT");
  });
});
