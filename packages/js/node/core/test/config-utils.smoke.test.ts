import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { describe, it } from "node:test";
import { environmentKeys, optionFields, toNumber } from "@dbx-tools/shared-core";
import { parse as parseYaml } from "yaml";
import { z } from "zod";
import {
  ENV_ONLY,
  name,
  resolveOptField,
  resolveOpts,
  resolveOptsAsync,
  resolveValue,
  text,
  type ConfigOptions,
} from "../src/config-utils.ts";

describe("app YAML subset parity", () => {
  it("matches shared YAML 1.2 scalar fixtures", () => {
    const fixturePath = resolve(
      import.meta.dirname,
      "../../../../test/fixtures/config/app-yaml.json",
    );
    const fixtures = JSON.parse(readFileSync(fixturePath, "utf8")) as Array<{
      name: string;
      source: string;
      expected: Record<string, string>;
    }>;

    for (const fixture of fixtures) {
      const appData = parseYaml(fixture.source) as Record<string, unknown>;
      const resolved = Object.fromEntries(
        Object.keys(fixture.expected).map((key) => [
          key,
          text(key, { scope: [], sources: "app", appData }),
        ]),
      );
      assert.deepEqual(resolved, fixture.expected, fixture.name);
    }
  });
});

/**
 * Default bundle fallback is Node-only because it shells out to the Databricks
 * CLI. The app-shape rules used to flatten `config.env` are pinned here.
 *
 * Each case runs in a CHILD process, because a stub `databricks` CLI is only
 * reachable through the `env` handed to a spawn - mutating `process.env.PATH` in
 * this process would leave `bundleFile` running the real CLI.
 */
describe("default bundle source", () => {
  it("reads the single app's config.env", () => {
    const result = probe(
      { resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } } },
      ["SAMPLE"],
    );
    assert.deepEqual(result.values, ["app"]);
    assert.equal(result.file, true);
  });

  it("ignores root variables", () => {
    const result = probe(
      {
        resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } },
        variables: { root_only: { value: "variable" } },
      },
      ["ROOT_ONLY", "SAMPLE"],
    );
    assert.deepEqual(result.values, [null, "app"]);
  });

  it("yields nothing when more than one app is defined", () => {
    const result = probe(
      {
        resources: {
          apps: {
            one: { config: { env: [{ name: "SAMPLE", value: "first" }] } },
            two: { config: { env: [{ name: "SAMPLE", value: "second" }] } },
          },
        },
      },
      ["SAMPLE"],
    );
    assert.deepEqual(result.values, [null]);
    assert.equal(result.file, true);
  });

  it("yields nothing when the single app carries no config.env", () => {
    const result = probe({ resources: { apps: { demo: { source_code_path: "." } } } }, ["SAMPLE"]);
    assert.equal(result.file, true);
    assert.deepEqual(result.values, [null]);
  });

  it("caches parsed bundle validation by path", () => {
    const result = probe(
      { resources: { apps: { demo: { config: { env: [{ name: "SAMPLE", value: "app" }] } } } } },
      ["SAMPLE", "SAMPLE"],
    );
    assert.deepEqual(result.values, ["app", "app"]);
    assert.equal(result.calls, 1);
  });

  it("passes only the explicit profile to bundle validation", () => {
    const result = probe({ resources: { apps: { demo: { config: { env: [] } } } } }, [], {
      ambientProfile: "ambient",
      profile: "resolved",
    });
    assert.deepEqual(result.arguments.slice(-2), ["--profile", "resolved"]);
    assert.equal(result.childProfile, "unset");
  });
});

interface ProbeResult {
  arguments: string[];
  childProfile: string;
  file: boolean;
  values: (string | null)[];
  calls: number;
}

/**
 * Resolve `keys` from a bundle whose `databricks bundle validate` prints
 * `payload`. Earlier default sources are empty, so lookup reaches the bundle
 * without any AppKit context or package dependency.
 */
function probe(
  payload: Record<string, unknown>,
  keys: string[],
  options: { ambientProfile?: string; profile?: string } = {},
): ProbeResult {
  const root = mkdtempSync(join(tmpdir(), "dbx-tools-config-"));
  try {
    const bin = join(root, "bin");
    const counter = join(root, ".calls");
    const argumentsFile = join(root, ".arguments");
    const profileFile = join(root, ".profile");
    const output = join(root, ".output");
    mkdirSync(bin, { recursive: true });
    writeFileSync(join(root, "package.json"), '{"name":"fixture"}\n');
    writeFileSync(join(root, "databricks.yml"), "bundle: {}\n");
    writeFileSync(output, JSON.stringify(payload));
    const stub = join(bin, "databricks");
    writeFileSync(
      stub,
      [
        "#!/bin/sh",
        `echo call >> ${quote(counter)}`,
        `printf '%s\\n' "$@" > ${quote(argumentsFile)}`,
        `printf '%s' "\${DATABRICKS_CONFIG_PROFILE-unset}" > ${quote(profileFile)}`,
        `cat ${quote(output)}`,
        "",
      ].join("\n"),
    );
    chmodSync(stub, 0o755);
    const fixture = resolve(dirname(new URL(import.meta.url).pathname), "fixtures/bundle-probe.ts");
    const env: Record<string, string> = {};
    for (const [key, value] of Object.entries(process.env)) {
      if (value !== undefined) env[key] = value;
    }
    delete env.DBX_TOOLS_CONFIG_BUNDLE;
    delete env.NODE_ENV;
    env.DBX_TOOLS_DATABRICKS_APP_ENV = "false";
    if (options.ambientProfile) env.DATABRICKS_CONFIG_PROFILE = options.ambientProfile;
    if (options.profile) env.PROBE_BUNDLE_PROFILE = options.profile;
    env.PATH = `${bin}:${process.env.PATH ?? ""}`;
    const result = spawnSync(process.execPath, [fixture, root, ...keys], {
      encoding: "utf8",
      env,
    });
    assert.equal(result.status, 0, result.stderr);
    const parsed = JSON.parse(result.stdout.trim()) as Omit<ProbeResult, "calls">;
    return {
      ...parsed,
      arguments: readFileSync(argumentsFile, "utf8").trim().split("\n"),
      childProfile: readFileSync(profileFile, "utf8"),
      calls: lineCount(counter),
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}

describe("toNumber", () => {
  it("uses the shared finite-number coercion", () => {
    assert.equal(toNumber("15,000"), 15_000);
    assert.equal(toNumber(""), undefined);
    assert.equal(toNumber("not-a-number"), undefined);
  });
});

describe("constant config source", () => {
  it("is first by default", () => {
    const key = `CONFIG_${crypto.randomUUID().replaceAll("-", "_")}`;
    process.env[key] = "environment";
    try {
      assert.equal(text(key, { data: { [key]: "configured" }, scope: [] }), "configured");
    } finally {
      delete process.env[key];
    }
  });

  it("is appended last when custom sources omit it", () => {
    const key = `CONFIG_${crypto.randomUUID().replaceAll("-", "_")}`;
    process.env[key] = "environment";
    try {
      assert.equal(
        text(key, {
          data: { [key]: "configured" },
          scope: [],
          sources: ["app", "env"],
        }),
        "environment",
      );
      delete process.env[key];
      assert.equal(
        text(key, {
          data: { [key]: ["", "configured"] },
          scope: [],
          sources: ["app", "env"],
        }),
        "configured",
      );
    } finally {
      delete process.env[key];
    }
  });
});

describe("schema-driven option resolution", () => {
  const schema = z.object({
    host: z.string().trim().min(1).optional().meta({ env: "SAMPLE_HOST" }),
    timeoutMs: z.number().int().positive().default(30_000),
    enabled: z
      .boolean()
      .default(false)
      .meta({ env: ["SAMPLE_ENABLED", "LEGACY_ENABLED"] }),
    limit: z.number().int().positive().catch(5).meta({ env: "SAMPLE_LIMIT" }),
    tags: z.array(z.string()).default([]).meta({ env: "SAMPLE_TAGS" }),
    allow: z.array(z.string()).default([]).meta({ env: "SAMPLE_ALLOW", merge: "union" }),
  });
  const data = (values: Record<string, string>): ConfigOptions => ({
    scope: [],
    sources: "config",
    data: values,
  });

  it("applies explicit values, then sources, then schema defaults", () => {
    assert.deepEqual(resolveOpts(schema, { host: "  explicit " }, data({ SAMPLE_HOST: "env" })), {
      host: "explicit",
      timeoutMs: 30_000,
      enabled: false,
      limit: 5,
      tags: [],
      allow: [],
    });
    assert.deepEqual(
      resolveOpts(
        schema,
        { host: "  " },
        data({
          SAMPLE_HOST: "env",
          TIMEOUT_MS: "1,500",
          LEGACY_ENABLED: "yes",
          SAMPLE_TAGS: "a, b c",
        }),
      ),
      {
        host: "env",
        timeoutMs: 1_500,
        enabled: true,
        limit: 5,
        tags: ["a", "b", "c"],
        allow: [],
      },
    );
  });

  it("skips file lookups for explicit-only options and runs transforms once", async () => {
    let transforms = 0;
    const explicitOnly = z.object({
      name: z
        .string()
        .transform((name) => `${name}-${++transforms}`)
        .optional()
        .meta({ env: [] }),
    });
    const options: ConfigOptions = {
      sources: "bundle",
      get bundleData(): never {
        throw new Error("unexpected bundle read");
      },
    };
    assert.deepEqual(resolveOpts(explicitOnly, undefined, options), {});
    assert.deepEqual(await resolveOptsAsync(explicitOnly, undefined, options), {});
    assert.equal(resolveOpts(explicitOnly, { name: "item" }, options).name, "item-1");
    assert.equal((await resolveOptsAsync(explicitOnly, { name: "item" }, options)).name, "item-2");
  });

  it("throws on invalid values with the field, key, and source but not the value", () => {
    assert.throws(
      () => resolveOpts(schema, null, data({ TIMEOUT_MS: "secret-looking" })),
      (error: Error) =>
        error.message.startsWith("Invalid timeoutMs from TIMEOUT_MS (config):") &&
        !error.message.includes("secret-looking"),
    );
    assert.throws(() => resolveOpts(schema, { timeoutMs: -1 }), /Invalid timeoutMs from explicit/);
  });

  it("keeps declared lenient fields lenient", () => {
    assert.equal(resolveOpts(schema, null, data({ SAMPLE_LIMIT: "many" })).limit, 5);
  });

  it("unions list fields across the explicit value and the first source", () => {
    assert.deepEqual(
      resolveOpts(
        schema,
        { allow: ["a@example.com"] },
        data({ SAMPLE_ALLOW: "b@example.com a@example.com" }),
      ).allow,
      ["a@example.com", "b@example.com"],
    );
    assert.deepEqual(resolveOpts(schema, { tags: ["x"] }, data({ SAMPLE_TAGS: "y" })).tags, ["x"]);
  });

  it("expands names with the caller's scope and prefix", () => {
    const options: ConfigOptions = {
      sources: "config",
      prefix: "SAMPLE",
      data: { DBX_TOOLS_SAMPLE_TIMEOUT_MS: "10" },
    };
    assert.equal(resolveOpts(schema, null, options).timeoutMs, 10);
    assert.equal(resolveOpts(schema, null, { ...options, scope: [] }).timeoutMs, 30_000);
  });

  it("does not read later sources when an earlier source or explicit value answers", () => {
    let bundleReads = 0;
    const options = {
      scope: [],
      sources: ["config", "bundle"],
      data: { SAMPLE_HOST: "config" },
      get bundleData() {
        bundleReads += 1;
        return { resources: { apps: { demo: { config: { env: [] } } } } };
      },
    } satisfies ConfigOptions;
    const field = optionFields(schema).find((entry) => entry.key === "host")!;
    assert.equal(resolveOptField(field, undefined, options)?.source, "config");
    assert.equal(resolveOptField(field, "explicit", options)?.source, "explicit");
    assert.equal(bundleReads, 0);
    assert.equal(resolveOptField(field, undefined, { ...options, data: {} }), undefined);
    assert.equal(bundleReads, 1);
  });

  it("requires the async variant only when the secret source is reached", async () => {
    const secret: ConfigOptions = {
      scope: [],
      sources: ["config", "secret"],
      secretScope: "scope",
    };
    assert.throws(() => resolveOpts(schema, null, secret), /requires resolveOptsAsync/);
    assert.equal(
      resolveOpts(
        schema,
        { host: "x" },
        {
          ...secret,
          data: {
            TIMEOUT_MS: "1",
            SAMPLE_ENABLED: "1",
            SAMPLE_LIMIT: "1",
            SAMPLE_TAGS: "a",
            SAMPLE_ALLOW: "a",
          },
        },
      ).host,
      "x",
    );
    const resolved = await resolveOptsAsync(schema, { host: "async" }, data({ TIMEOUT_MS: "2" }));
    assert.equal(resolved.host, "async");
    assert.equal(resolved.timeoutMs, 2);
  });
});

describe("resolved config values", () => {
  it("normalizes human-friendly environment names", () => {
    assert.deepEqual(environmentKeys("lakebaseEndpoint"), [
      "lakebaseEndpoint",
      "LAKEBASEENDPOINT",
      "LAKEBASE_ENDPOINT",
    ]);
  });

  it("adds the dbx-tools scope exactly once for bare config keys", () => {
    const canonical = "DBX_TOOLS_POSTGRES_ROLE";
    const doubled = "DBX_TOOLS_DBX_TOOLS_POSTGRES_ROLE";
    process.env[canonical] = "canonical";
    process.env[doubled] = "doubled";
    try {
      assert.equal(name("POSTGRES_ROLE"), canonical);
      assert.equal(text("POSTGRES_ROLE"), "canonical");
    } finally {
      delete process.env[canonical];
      delete process.env[doubled];
    }
  });

  it("keeps standard external environment names exact", () => {
    process.env.DATABRICKS_APP_PORT = "8000";
    try {
      assert.equal(text("DATABRICKS_APP_PORT", ENV_ONLY), "8000");
    } finally {
      delete process.env.DATABRICKS_APP_PORT;
    }
  });

  it("prefers bundle data before app data", () => {
    assert.equal(
      resolveValue("SAMPLE", {
        appData: { env: [{ name: "SAMPLE", value: "from-app" }] },
        bundleData: {
          resources: {
            apps: {
              demo: { config: { env: [{ name: "SAMPLE", value: "from-bundle" }] } },
            },
          },
        },
        scope: [],
        sources: ["bundle", "app"],
      }),
      "from-bundle",
    );
  });

  it("resolves bundle and app resource references", () => {
    assert.equal(
      resolveValue("WAREHOUSE", {
        appData: {
          env: [{ name: "WAREHOUSE", valueFrom: "warehouse" }],
          resources: [{ name: "warehouse", sql_warehouse: { id: "abc123" } }],
        },
        scope: [],
        sources: "app",
      }),
      "abc123",
    );
    assert.equal(
      resolveValue("DATABASE", {
        bundleData: {
          resources: {
            apps: {
              demo: {
                config: { env: [{ name: "DATABASE", value_from: "postgres" }] },
                resources: [{ name: "postgres", postgres: { database: "appdb" } }],
              },
            },
          },
        },
        scope: [],
        sources: "bundle",
      }),
      "appdb",
    );
  });
});

describe("config file discovery", () => {
  it("caches a missing dotenv file", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-tools-config-missing-"));
    try {
      writeFileSync(join(root, "package.json"), '{"name":"fixture"}\n');
      const key = `MISSING_${crypto.randomUUID().replaceAll("-", "_")}`;
      const options = { cwd: root, scope: [] as const, sources: "dotenv" as const };
      assert.equal(text(key, options), undefined);
      writeFileSync(join(root, ".env"), `${key}=late\n`);
      assert.equal(text(key, options), undefined);
    } finally {
      rmSync(root, { force: true, recursive: true });
    }
  });
});

function quote(value: string): string {
  return `'${value.replaceAll("'", "'\\''")}'`;
}

function lineCount(path: string): number {
  try {
    return readFileSync(path, "utf8").trim().split("\n").filter(Boolean).length;
  } catch {
    return 0;
  }
}

describe("opt-in Databricks Secrets source", () => {
  it("is excluded from defaults and does not read past an earlier value", () => {
    const disabled = secretProbe("SIGNING_KEY", {});
    assert.deepEqual(disabled.result.results, [null]);
    assert.deepEqual(disabled.calls, []);
    for (const source of ["config", "env", "dotenv", "bundle", "app"] as const) {
      const result = secretProbe(
        "SIGNING_KEY",
        {
          sources: [source, "secret"],
          data: source === "config" ? { SIGNING_KEY: "earlier" } : undefined,
          bundleData: {
            resources: {
              apps: { app: { config: { env: [{ name: "SIGNING_KEY", value: "earlier" }] } } },
            },
          },
          appData: { env: [{ name: "SIGNING_KEY", value: "earlier" }] },
        },
        { earlierSource: source },
      );
      assert.deepEqual(result.result.results, ["earlier"], source);
      assert.deepEqual(result.calls, [], source);
    }
  });

  it("preserves caller source order and the existing implicit config fallback", () => {
    const result = secretProbe("SIGNING_KEY", {
      sources: "secret",
      data: { SIGNING_KEY: "configured" },
    });
    assert.deepEqual(result.result.results, ["secret-value"]);
    const missing = secretProbe(
      "SIGNING_KEY",
      { sources: "secret", data: { SIGNING_KEY: "configured" } },
      { secrets: {} },
    );
    assert.deepEqual(missing.result.results, ["configured"]);
    for (const sources of [
      ["secret", "env"],
      ["env", "secret"],
    ] as const) {
      const ordered = secretProbe("SIGNING_KEY", { sources }, { earlierSource: "env" });
      assert.deepEqual(ordered.result.results, [
        sources[0] === "secret" ? "secret-value" : "earlier",
      ]);
    }
  });

  it("appends secrets to defaults only when secretScope is supplied", () => {
    const result = secretProbe(
      "SIGNING_KEY",
      { secretScope: "team" },
      { secrets: { team: { SIGNING_KEY: "team-key" } } },
    );
    assert.deepEqual(result.result.results, ["team-key"]);
    assert.ok(result.calls.length > 0);
    assert.ok(result.calls.every(([scope]) => scope === "team"));
    for (const source of ["config", "env", "dotenv", "bundle", "app"] as const) {
      const earlier = secretProbe(
        "SIGNING_KEY",
        {
          secretScope: "team",
          data: source === "config" ? { SIGNING_KEY: "earlier" } : undefined,
          bundleData:
            source === "bundle"
              ? {
                  resources: {
                    apps: { app: { config: { env: [{ name: "SIGNING_KEY", value: "earlier" }] } } },
                  },
                }
              : undefined,
          appData:
            source === "app" ? { env: [{ name: "SIGNING_KEY", value: "earlier" }] } : undefined,
        },
        { earlierSource: source },
      );
      assert.deepEqual(earlier.result.results, ["earlier"], source);
      assert.deepEqual(earlier.calls, [], source);
    }
  });

  it("does not insert secrets into explicit sources when secretScope is supplied", () => {
    for (const sources of ["env", ["env"], []] as const) {
      const result = secretProbe("SIGNING_KEY", { sources, secretScope: "team" });
      assert.deepEqual(result.result.results, [null]);
      assert.deepEqual(result.calls, []);
    }
    for (const sources of [
      ["secret", "env"],
      ["env", "secret"],
    ] as const) {
      const result = secretProbe(
        "SIGNING_KEY",
        { sources, secretScope: "team" },
        { earlierSource: "env", secrets: { team: { SIGNING_KEY: "team-key" } } },
      );
      assert.deepEqual(result.result.results, [sources[0] === "secret" ? "team-key" : "earlier"]);
      assert.equal(result.calls.length > 0, sources[0] === "secret");
    }
  });

  it("uses explicit secretScope before config, environment, and project scope fallbacks", () => {
    const result = secretProbe(
      "SIGNING_KEY",
      {
        sources: "secret",
        secretScope: "explicit",
        data: { CONFIG_SECRET_SCOPE: "configured" },
      },
      {
        env: { DBX_TOOLS_CONFIG_SECRET_SCOPE: "environment" },
        secrets: {
          explicit: { SIGNING_KEY: "explicit-key" },
          configured: { SIGNING_KEY: "configured-key" },
          environment: { SIGNING_KEY: "environment-key" },
          "acme-customer-app": { SIGNING_KEY: "project-key" },
        },
      },
    );
    assert.deepEqual(result.result.results, ["explicit-key"]);
    assert.ok(result.calls.every(([scope]) => scope === "explicit"));
  });

  it("uses the dash-tokenized project scope and scoped candidates before bare keys", () => {
    const result = secretProbe(
      "signingKey",
      { sources: "secret" },
      {
        secrets: {
          "acme-customer-app": { DBX_TOOLS_SIGNING_KEY: "scoped", SIGNING_KEY: "bare" },
        },
      },
    );
    assert.deepEqual(result.result.results, ["scoped"]);
    assert.deepEqual(result.calls, [
      ["acme-customer-app", "dbx_tools_signingkey"],
      ["acme-customer-app", "signingkey"],
      ["acme-customer-app", "dbx_tools_signing_key"],
    ]);
  });

  it("reads the scope through configUtils, lowercases identifiers, and preserves literal dots", () => {
    const result = secretProbe(
      "signing.key",
      { sources: "secret", scope: [] },
      {
        env: {
          CONFIG_SECRET_SCOPE: "ignored",
          DBX_TOOLS_CONFIG_SECRET_SCOPE: "Team.Dev_One-2@Acme",
        },
        secrets: { "TEAM.DEV_ONE-2@ACME": { "SIGNING.KEY": "configured-scope" } },
      },
    );
    assert.deepEqual(result.result.results, ["configured-scope"]);
    assert.deepEqual(result.calls, [["team.dev_one-2@acme", "signing.key"]]);
    const dotted = secretProbe(
      "signing.key",
      {
        sources: "secret",
        data: { CONFIG_SECRET_SCOPE: "override.scope" },
        scope: [],
      },
      { secrets: { "override.scope": { "signing.key": "literal" } } },
    );
    assert.deepEqual(dotted.result.results, ["literal"]);
  });

  it("deduplicates identifiers case-insensitively without lowercasing secret values", () => {
    const value = secretProbe(
      "Signing_Key",
      { sources: "secret", secretScope: "TEAM" },
      { secrets: { team: { SIGNING_KEY: "  MiXeD-Secret-Value  " } } },
    );
    assert.deepEqual(value.result.results, ["MiXeD-Secret-Value"]);
    assert.deepEqual(value.calls, [
      ["team", "dbx_tools_signing_key"],
      ["team", "signing_key"],
    ]);
    const missing = secretProbe(
      "Signing_Key",
      { sources: "secret", secretScope: "TEAM" },
      { secrets: {} },
    );
    assert.deepEqual(missing.result.results, [null]);
    assert.deepEqual(missing.calls, value.calls);
  });

  it("keeps candidate order and capability prefixes within the secret scope", () => {
    const result = secretProbe(
      "signing-key",
      { sources: "secret", prefix: "MACHINE" },
      {
        env: { CONFIG_SECRET_SCOPE: "team" },
        secrets: { team: { DBX_TOOLS_MACHINE_SIGNING_KEY: "scoped", SIGNING_KEY: "bare" } },
      },
    );
    assert.deepEqual(result.result.results, ["scoped"]);
    assert.equal(result.calls.at(-1)?.[1], "dbx_tools_machine_signing_key");
  });

  it("falls back through missing candidates and absent scopes", () => {
    const result = secretProbe(
      "signingKey",
      { sources: "secret" },
      {
        secrets: { "acme-customer-app": { SIGNING_KEY: "bare" } },
      },
    );
    assert.deepEqual(result.result.results, ["bare"]);
    const missingScopes: Record<string, Record<string, string>>[] = [
      {},
      { "acme-customer-app": {} },
    ];
    for (const secrets of missingScopes) {
      const missing = secretProbe("SIGNING_KEY", { sources: "secret" }, { secrets });
      assert.deepEqual(missing.result.results, [null]);
      assert.deepEqual(
        missing.calls.map((call) => call[1]),
        ["dbx_tools_signing_key", "signing_key"],
      );
    }
  });

  it("uses the optional auth peer without invoking a CLI or requiring a profile", () => {
    const result = secretProbe("SIGNING_KEY", { sources: "secret" });
    assert.deepEqual(result.result.results, ["secret-value"]);
    assert.equal(result.stderr.includes("fixture-token"), false);
  });

  it("falls back when credentials, access, or the remote service are unavailable", () => {
    for (const failure of [
      "auth",
      "network",
      "timeout",
      "body-network",
      "unauthenticated",
      "permission",
      "server",
      "unavailable",
      "rate-limit",
      "invalid-parameter",
      "permission-dne",
      "unstructured-404",
      "redirect",
      "empty-body",
      "no-content",
      "accepted",
    ]) {
      const result = secretProbe(
        "SIGNING_KEY",
        { sources: ["secret", "env"] },
        { failure, earlierSource: "env" },
      );
      assert.deepEqual(result.result.results, ["earlier"], failure);
      assert.equal(result.result.error, undefined, failure);
      assert.equal(result.stderr.includes("private-value"), false, failure);
      assert.equal(result.calls.length, failure === "auth" ? 0 : 2, failure);
      const missing = secretProbe("SIGNING_KEY", { sources: "secret" }, { failure });
      assert.deepEqual(missing.result.results, [null], failure);
    }
  });

  it("throws sanitized errors for malformed successful responses", () => {
    for (const failure of ["json", "schema", "base64", "utf8"]) {
      const result = secretProbe(
        "SIGNING_KEY",
        { sources: ["secret", "env"] },
        { failure, earlierSource: "env" },
      );
      assert.match(result.result.error!, /Unable to (read|decode)/, failure);
      assert.equal(result.result.error!.includes("private-value"), false);
      assert.equal(result.stderr.includes("private-value"), false);
      assert.equal(result.result.hasCause, false);
    }
  });

  it("retries an unavailable secret source on the next lookup", () => {
    const result = secretProbe(
      "SIGNING_KEY",
      { sources: ["secret", "env"] },
      { failure: "network", earlierSource: "env", reads: 2 },
    );
    assert.deepEqual(result.result.results, ["earlier", "earlier"]);
    assert.equal(result.calls.length, 4);
  });

  it("does not cache secret values between lookups", () => {
    const result = secretProbe("SIGNING_KEY", { sources: "secret" }, { reads: 2 });
    assert.deepEqual(result.result.results, ["secret-value", "secret-value"]);
    assert.equal(result.calls.length, 4);
  });

  it("uses normal whitespace and empty-value fallback rules", () => {
    const result = secretProbe(
      "signing.key",
      { sources: "secret" },
      {
        secrets: {
          "acme-customer-app": { "DBX_TOOLS_signing.key": " \n ", "signing.key": " fallback " },
        },
      },
    );
    assert.deepEqual(result.result.results, ["fallback"]);
    assert.deepEqual(
      result.calls.map((call) => call[1]),
      ["dbx_tools_signing.key", "signing.key"],
    );
    const empty = secretProbe(
      "SIGNING_KEY",
      { sources: ["secret", "env"] },
      {
        secrets: { "acme-customer-app": { SIGNING_KEY: "" } },
        earlierSource: "env",
      },
    );
    assert.deepEqual(empty.result.results, ["earlier"]);
  });

  it("reads a scope from dotenv without recursing into secret lookup", () => {
    const result = secretProbe(
      "SIGNING_KEY",
      { sources: "secret" },
      {
        dotenv: "CONFIG_SECRET_SCOPE=DotenvScope\n",
        secrets: { DotenvScope: { SIGNING_KEY: "dotenv-scoped" } },
      },
    );
    assert.deepEqual(result.result.results, ["dotenv-scoped"]);
    assert.equal(result.calls[0]?.[0], "dotenvscope");
  });

  it("skips overlong keys and treats invalid scope names as misses", () => {
    const key = "X".repeat(128);
    const valid = secretProbe(
      key,
      { sources: "secret" },
      {
        secrets: { "acme-customer-app": { [key]: "long-key" } },
      },
    );
    assert.deepEqual(valid.result.results, ["long-key"]);
    assert.equal(valid.calls.length, 1);
    for (const scope of ["bad/scope", "bad scope", "X".repeat(129)]) {
      const invalid = secretProbe(
        "SIGNING_KEY",
        { sources: ["secret", "env"] },
        {
          env: { CONFIG_SECRET_SCOPE: scope, SIGNING_KEY: "fallback" },
        },
      );
      assert.deepEqual(invalid.result.results, ["fallback"]);
      assert.deepEqual(invalid.calls, []);
    }
    for (const secretScope of ["", "bad/scope", "bad scope", "X".repeat(129)]) {
      const invalid = secretProbe(
        "SIGNING_KEY",
        { sources: ["secret", "env"], secretScope },
        {
          env: { CONFIG_SECRET_SCOPE: "valid", SIGNING_KEY: "fallback" },
          secrets: { valid: { SIGNING_KEY: "unexpected" } },
        },
      );
      assert.deepEqual(invalid.result.results, ["fallback"]);
      assert.deepEqual(invalid.calls, []);
    }
  });

  it("keeps synchronous APIs lazy and requires async APIs upon reaching secrets", () => {
    const earlier = secretProbe(
      "SIGNING_KEY",
      { sources: ["env", "secret"] },
      { earlierSource: "env", sync: true },
    );
    assert.deepEqual(earlier.result.results, ["earlier"]);
    assert.deepEqual(earlier.calls, []);
    const reached = secretProbe("SIGNING_KEY", { sources: "secret" }, { sync: true });
    assert.match(reached.result.error!, /requires textAsync or resolveValueAsync/);
    assert.deepEqual(reached.calls, []);
  });

  it("warns once only when the optional auth peer is needed and unavailable", () => {
    const root = mkdtempSync(join(tmpdir(), "dbx-tools-no-secret-auth-"));
    try {
      writeFileSync(join(root, "package.json"), '{"name":"no-secret-auth","type":"module"}');
      const module = join(root, "config.mjs");
      const build = spawnSync(
        process.execPath,
        [
          "build",
          join(import.meta.dirname, "../src/config-utils.ts"),
          "--target=bun",
          "--outfile",
          module,
        ],
        { encoding: "utf8" },
      );
      assert.equal(build.status, 0, build.stderr);
      const script = `
        import { text, textAsync } from ${JSON.stringify(module)};
        process.env.SIGNING_KEY = "fallback";
        const first = text("SIGNING_KEY", { sources: ["env", "secret"] });
        const results = await Promise.all(Array.from({ length: 3 }, () =>
          textAsync("SIGNING_KEY", { sources: ["secret", "env"] })));
        const absent = await textAsync("ABSENT", { sources: "secret" });
        console.log(JSON.stringify({ first, results, absent }));
      `;
      for (const unloadable of [false, true]) {
        if (unloadable) {
          const peer = join(root, "node_modules/@dbx-tools/auth");
          mkdirSync(peer, { recursive: true });
          writeFileSync(
            join(peer, "package.json"),
            JSON.stringify({
              name: "@dbx-tools/auth",
              type: "module",
              exports: "./index.js",
            }),
          );
          writeFileSync(join(peer, "index.js"), 'throw new Error("private-value");');
        }
        const result = spawnSync(
          process.execPath,
          ["--no-install", "--no-env-file", "--eval", script],
          {
            cwd: root,
            encoding: "utf8",
            env: {
              ...process.env,
              DBX_TOOLS_CONFIG_BUNDLE: "false",
              DBX_TOOLS_CONFIG_DOTENV: "false",
              DBX_TOOLS_CONFIG_APP: "false",
              DBX_TOOLS_CONFIG_SECRET_SCOPE: "fixture",
              LOG_LEVEL: "warn",
            },
          },
        );
        assert.equal(result.status, 0, result.stderr);
        const output = JSON.parse(result.stdout);
        assert.equal(output.first, "fallback");
        assert.deepEqual(output.results, ["fallback", "fallback", "fallback"]);
        assert.equal(output.absent, undefined);
        assert.equal(result.stderr.match(/install the optional @dbx-tools\/auth peer/g)?.length, 1);
        assert.equal(result.stderr.includes("private-value"), false);
      }
      const earlier = spawnSync(
        process.execPath,
        [
          "--no-install",
          "--no-env-file",
          "--eval",
          `
        import { textAsync } from ${JSON.stringify(module)};
        console.log(await textAsync("SIGNING_KEY", {
          sources: ["config", "secret"], data: { SIGNING_KEY: "earlier" },
        }));
      `,
        ],
        { cwd: root, encoding: "utf8" },
      );
      assert.equal(earlier.status, 0, earlier.stderr);
      assert.equal(earlier.stdout.trim(), "earlier");
      assert.equal(earlier.stderr, "");
    } finally {
      rmSync(root, { recursive: true, force: true });
    }
  });
});

/** Isolated process fixture: no real workspace, credentials, CLI, or network. */
function secretProbe(
  key: string,
  options: ConfigOptions,
  fixture: {
    earlierSource?: string;
    secrets?: Record<string, Record<string, string>>;
    failure?: string;
    reads?: number;
    env?: NodeJS.ProcessEnv;
    dotenv?: string;
    sync?: boolean;
  } = {},
): {
  result: { results?: (string | null)[]; error?: string; hasCause?: boolean };
  calls: string[][];
  stderr: string;
} {
  const root = mkdtempSync(join(tmpdir(), "dbx-tools-secret-"));
  try {
    const calls = join(root, "calls.jsonl");
    writeFileSync(join(root, "package.json"), '{"name":"@Acme/CustomerApp"}');
    if (fixture.earlierSource === "dotenv" || fixture.dotenv) {
      writeFileSync(join(root, ".env"), fixture.dotenv ?? "SIGNING_KEY=earlier\n");
    }
    const env = { ...process.env };
    for (const name of Object.keys(env)) {
      if (/^(DBX_TOOLS_|DATABRICKS_|SIGNING_KEY$|CONFIG_SECRET_SCOPE$)/.test(name)) {
        delete env[name];
      }
    }
    Object.assign(env, {
      DBX_TOOLS_CONFIG_BUNDLE: "false",
      DBX_TOOLS_DATABRICKS_APP_ENV: "false",
      DATABRICKS_CONFIG_FILE: join(root, "no-profiles"),
      DATABRICKS_HOST: "https://example.cloud.databricks.com",
      DATABRICKS_TOKEN: "fixture-token",
      DATABRICKS_AUTH_TYPE: "pat",
      PROBE_CALLS: calls,
      PROBE_SECRETS: JSON.stringify(
        fixture.secrets ?? { "acme-customer-app": { SIGNING_KEY: "secret-value" } },
      ),
      PROBE_FAILURE: fixture.failure ?? "",
      PROBE_READS: String(fixture.reads ?? 1),
      PROBE_SYNC: String(fixture.sync ?? false),
    });
    if (fixture.earlierSource === "env") env.SIGNING_KEY = "earlier";
    Object.assign(env, fixture.env);
    const result = spawnSync(
      process.execPath,
      [
        "--no-env-file",
        join(import.meta.dirname, "fixtures/secret-probe.ts"),
        key,
        JSON.stringify({ cwd: root, ...options }),
      ],
      { cwd: root, env, encoding: "utf8" },
    );
    assert.equal(result.status, 0, result.stderr);
    return {
      result: JSON.parse(result.stdout),
      calls: lineCount(calls)
        ? readFileSync(calls, "utf8")
            .trim()
            .split("\n")
            .map((line) => JSON.parse(line))
        : [],
      stderr: result.stderr,
    };
  } finally {
    rmSync(root, { force: true, recursive: true });
  }
}
